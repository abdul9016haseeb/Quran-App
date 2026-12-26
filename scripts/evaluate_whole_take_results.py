#!/usr/bin/env python3
"""Read-only evaluator for TajweedFormer whole-take Stage 2 JSONL experiments.

Uses only the Python standard library. Reads app-exported JSONL records, validates
the known schema, separates bank-search and oracle-alternative candidates, and
emits descriptive per-take tables plus optional machine-readable aggregates.

This tool never edits raw records, never generates candidates, and never derives
a calibrated decision threshold.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import statistics
import sys
from pathlib import Path
from typing import Any

EVALUATOR_VERSION = "1.0.0"
SUPPORTED_SCORING_VERSIONS = {"m1.3a-stage2-v1"}
EXPECTED_SCHEMA = {
    "classCount": 38,
    "frameMs": 20,
    "blankToken": 0,
    "wordBarToken": 1,
}
BANK_FAMILIES = ("OMISSION", "REPETITION", "SUBSTITUTION", "WRONG_AYAH")
ALL_FAMILIES = ("REFERENCE", *BANK_FAMILIES)
EXPECTED_FAMILY_LABELS = frozenset((*BANK_FAMILIES, "REFERENCE", "NONE"))


class JsonParseError(ValueError):
    pass


def _reject_constant(value: str) -> None:
    raise JsonParseError(f"non-finite JSON constant is not allowed: {value}")


def strict_json_loads(text: str) -> Any:
    return json.loads(text, parse_constant=_reject_constant)


def _is_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _is_number(value: Any) -> bool:
    if not isinstance(value, (int, float)) or isinstance(value, bool):
        return False
    try:
        return math.isfinite(float(value))
    except (OverflowError, ValueError):
        return False


def _is_nonempty_str(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _require_keys(
    obj: dict[str, Any], required: tuple[str, ...], prefix: str, errors: list[str]
) -> bool:
    ok = True
    for key in required:
        if key not in obj:
            errors.append(f"{prefix}.{key}: missing")
            ok = False
    return ok


def _validate_candidate(
    candidate: Any,
    index: int,
    ref_forward: float | None,
    errors: list[str],
    warnings: list[str],
) -> bool:
    prefix = f"candidates[{index}]"
    if not isinstance(candidate, dict):
        errors.append(f"{prefix}: must be an object")
        return False
    before = len(errors)
    _require_keys(
        candidate,
        (
            "candidateId",
            "family",
            "isOracleAlternative",
            "sdkWordIndex",
            "sourceSurah",
            "sourceAyah",
            "tokenCount",
            "validPath",
            "failureCode",
            "failureMessage",
            "forwardLogScore",
            "viterbiLogScore",
            "deltaForwardVsReference",
        ),
        prefix,
        errors,
    )
    if "sourceWordIndex" not in candidate and "legacy_missing_source_word_index" not in warnings:
        warnings.append("legacy_missing_source_word_index")
    if not _is_nonempty_str(candidate.get("candidateId")):
        errors.append(f"{prefix}.candidateId: must be a non-empty string")
    if candidate.get("family") not in ALL_FAMILIES:
        errors.append(f"{prefix}.family: unknown family {candidate.get('family')!r}")
    if not isinstance(candidate.get("isOracleAlternative"), bool):
        errors.append(f"{prefix}.isOracleAlternative: must be boolean")
    for key in ("sdkWordIndex", "sourceWordIndex"):
        value = candidate.get(key)
        if value is not None and (not _is_int(value) or value < 0):
            errors.append(f"{prefix}.{key}: must be null or a non-negative integer")
    for key in ("sourceSurah", "sourceAyah"):
        value = candidate.get(key)
        if value is not None and (not _is_int(value) or value < 1):
            errors.append(f"{prefix}.{key}: must be null or a positive integer")
    token_count = candidate.get("tokenCount")
    if not _is_int(token_count) or token_count < 0:
        errors.append(f"{prefix}.tokenCount: must be a non-negative integer")
    valid_path = candidate.get("validPath")
    if not isinstance(valid_path, bool):
        errors.append(f"{prefix}.validPath: must be boolean")
        return False

    fwd = candidate.get("forwardLogScore")
    vit = candidate.get("viterbiLogScore")
    delta = candidate.get("deltaForwardVsReference")
    failure_code = candidate.get("failureCode")
    failure_message = candidate.get("failureMessage")
    if valid_path:
        if failure_code is not None or failure_message is not None:
            errors.append(f"{prefix}: validPath=true requires null failure fields")
        if not _is_number(fwd) or not _is_number(vit):
            errors.append(f"{prefix}: validPath=true requires finite forward/viterbi scores")
        else:
            if fwd < vit - 1e-6:
                errors.append(f"{prefix}: forwardLogScore < viterbiLogScore")
            if ref_forward is not None:
                if not _is_number(delta):
                    errors.append(
                        f"{prefix}.deltaForwardVsReference: must be finite when reference is valid"
                    )
                elif abs((fwd - ref_forward) - delta) > 1e-6:
                    errors.append(
                        f"{prefix}.deltaForwardVsReference: does not equal forward - reference"
                    )
            elif delta is not None:
                errors.append(
                    f"{prefix}.deltaForwardVsReference: must be null when reference is invalid"
                )
    else:
        if not _is_nonempty_str(failure_code):
            errors.append(f"{prefix}.failureCode: invalidPath requires a non-empty code")
        if failure_message is not None and not isinstance(failure_message, str):
            errors.append(f"{prefix}.failureMessage: must be string or null")
        if fwd is not None or vit is not None or delta is not None:
            errors.append(f"{prefix}: invalidPath must have null forward/viterbi/delta scores")
    return len(errors) == before


def _validate_record(record: Any) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []
    if not isinstance(record, dict):
        return ["record: must be a JSON object"], warnings

    _require_keys(
        record,
        (
            "scoringVersion",
            "experimentConfigId",
            "recordedAtMs",
            "takeId",
            "surah",
            "ayah",
            "sdkWordCount",
            "bankId",
            "frameCount",
            "classCount",
            "frameMs",
            "blankToken",
            "wordBarToken",
            "deduplicatedCount",
            "normalization",
            "reference",
            "familyResults",
            "candidates",
        ),
        "record",
        errors,
    )
    version = record.get("scoringVersion")
    if version not in SUPPORTED_SCORING_VERSIONS:
        errors.append(f"record.scoringVersion: unsupported version {version!r}")
    if not _is_nonempty_str(record.get("experimentConfigId")):
        errors.append("record.experimentConfigId: must be a non-empty string")
    if not _is_int(record.get("recordedAtMs")) or record.get("recordedAtMs", -1) < 0:
        errors.append("record.recordedAtMs: must be a non-negative integer")
    if not _is_int(record.get("takeId")):
        errors.append("record.takeId: must be an integer")
    identity_keys = ("sessionId", "takeKey", "recordId")
    present_identity = [key for key in identity_keys if key in record]
    if present_identity:
        for key in identity_keys:
            if key not in record:
                errors.append(f"record.{key}: missing in modern identity record")
            elif not _is_nonempty_str(record.get(key)):
                errors.append(f"record.{key}: must be a non-empty string")
        session_id = record.get("sessionId")
        take_key = record.get("takeKey")
        take_id = record.get("takeId")
        if (
            _is_nonempty_str(session_id)
            and _is_nonempty_str(take_key)
            and _is_int(take_id)
            and take_key != f"{session_id}:{take_id}"
        ):
            errors.append("record.takeKey: must equal '<sessionId>:<takeId>'")
    else:
        warnings.append("legacy_missing_identity")
    surah = record.get("surah")
    if not _is_int(surah) or not 1 <= surah <= 114:
        errors.append("record.surah: must be an integer in 1..114")
    ayah = record.get("ayah")
    if not _is_int(ayah) or ayah < 1:
        errors.append("record.ayah: must be a positive integer")
    if not _is_int(record.get("sdkWordCount")) or record.get("sdkWordCount", 0) < 1:
        errors.append("record.sdkWordCount: must be a positive integer")
    if not _is_nonempty_str(record.get("bankId")):
        errors.append("record.bankId: must be a non-empty string")
    if not _is_int(record.get("frameCount")) or record.get("frameCount", -1) < 0:
        errors.append("record.frameCount: must be a non-negative integer")
    for key, expected in EXPECTED_SCHEMA.items():
        if not _is_int(record.get(key)) or record.get(key) != expected:
            errors.append(f"record.{key}: expected {expected} for supported schema")
    dedup = record.get("deduplicatedCount")
    if not _is_int(dedup) or dedup < 0:
        errors.append("record.deduplicatedCount: must be a non-negative integer")

    normalization = record.get("normalization")
    if not isinstance(normalization, dict):
        errors.append("record.normalization: must be an object")
    else:
        _require_keys(
            normalization,
            ("normalized", "maxAbsRowSumError", "tolerance", "scoreScaleLabel"),
            "normalization",
            errors,
        )
        normalized = normalization.get("normalized")
        tolerance = normalization.get("tolerance")
        max_err = normalization.get("maxAbsRowSumError")
        label = normalization.get("scoreScaleLabel")
        if not isinstance(normalized, bool):
            errors.append("normalization.normalized: must be boolean")
        if not _is_number(tolerance) or tolerance < 0:
            errors.append("normalization.tolerance: must be finite and non-negative")
        if max_err is not None and not _is_number(max_err):
            errors.append("normalization.maxAbsRowSumError: must be finite number or null")
        if not _is_nonempty_str(label):
            errors.append("normalization.scoreScaleLabel: must be a non-empty string")
        if normalized is True:
            if label != "log_probabilities":
                errors.append(
                    "normalization.scoreScaleLabel: normalized=true requires log_probabilities"
                )
            if not _is_number(max_err) or not _is_number(tolerance):
                errors.append(
                    "normalization: normalized=true requires finite maxAbsRowSumError"
                )
            elif max_err > tolerance + 1e-12:
                errors.append(
                    "normalization.maxAbsRowSumError: exceeds tolerance despite normalized=true"
                )
        elif normalized is False:
            if label == "log_probabilities":
                errors.append(
                    "normalization.scoreScaleLabel: normalized=false cannot be log_probabilities"
                )
            if _is_number(max_err) and _is_number(tolerance) and max_err <= tolerance:
                errors.append(
                    "normalization.normalized: false but maxAbsRowSumError is within tolerance"
                )

    reference = record.get("reference")
    ref_forward: float | None = None
    if not isinstance(reference, dict):
        errors.append("record.reference: must be an object")
    else:
        _require_keys(
            reference,
            (
                "validPath",
                "failureCode",
                "failureMessage",
                "tokenCount",
                "forwardLogScore",
                "viterbiLogScore",
            ),
            "reference",
            errors,
        )
        ref_valid = reference.get("validPath")
        if not isinstance(ref_valid, bool):
            errors.append("reference.validPath: must be boolean")
        if not _is_int(reference.get("tokenCount")) or reference.get("tokenCount", -1) < 0:
            errors.append("reference.tokenCount: must be a non-negative integer")
        fwd = reference.get("forwardLogScore")
        vit = reference.get("viterbiLogScore")
        if ref_valid is True:
            if reference.get("failureCode") is not None or reference.get("failureMessage") is not None:
                errors.append("reference: validPath=true requires null failure fields")
            if not _is_number(fwd) or not _is_number(vit):
                errors.append("reference: validPath=true requires finite forward/viterbi scores")
            else:
                ref_forward = float(fwd)
                if fwd < vit - 1e-6:
                    errors.append("reference: forwardLogScore < viterbiLogScore")
        elif ref_valid is False:
            if not _is_nonempty_str(reference.get("failureCode")):
                errors.append("reference.failureCode: invalidPath requires a non-empty code")
            if fwd is not None or vit is not None:
                errors.append("reference: invalidPath requires null forward/viterbi scores")

    candidates = record.get("candidates")
    candidates_structurally_valid = False
    candidate_ids: set[str] = set()
    if not isinstance(candidates, list):
        errors.append("record.candidates: must be an array")
    else:
        candidates_structurally_valid = True
        for idx, candidate in enumerate(candidates):
            if not _validate_candidate(candidate, idx, ref_forward, errors, warnings):
                candidates_structurally_valid = False
            if isinstance(candidate, dict) and isinstance(candidate.get("candidateId"), str):
                cid = candidate["candidateId"]
                if cid in candidate_ids:
                    errors.append(f"candidates[{idx}].candidateId: duplicate {cid!r}")
                    candidates_structurally_valid = False
                candidate_ids.add(cid)

    family_results = record.get("familyResults")
    if not isinstance(family_results, list):
        errors.append("record.familyResults: must be an array")
    else:
        by_family: dict[str, dict[str, Any]] = {}
        for idx, family_result in enumerate(family_results):
            prefix = f"familyResults[{idx}]"
            if not isinstance(family_result, dict):
                errors.append(f"{prefix}: must be an object")
                continue
            _require_keys(
                family_result,
                (
                    "family",
                    "bankSearchScore",
                    "bestCandidateId",
                    "bestSdkWordIndex",
                    "validCandidates",
                    "invalidCandidates",
                    "totalCandidates",
                ),
                prefix,
                errors,
            )
            family = family_result.get("family")
            if family not in BANK_FAMILIES:
                errors.append(f"{prefix}.family: unknown bank family {family!r}")
                continue
            if family in by_family:
                errors.append(f"{prefix}.family: duplicate family {family}")
                continue
            by_family[family] = family_result
            score = family_result.get("bankSearchScore")
            if score is not None and not _is_number(score):
                errors.append(f"{prefix}.bankSearchScore: must be finite number or null")
            best_id = family_result.get("bestCandidateId")
            if best_id is not None and not isinstance(best_id, str):
                errors.append(f"{prefix}.bestCandidateId: must be string or null")
            for key in ("validCandidates", "invalidCandidates", "totalCandidates"):
                if not _is_int(family_result.get(key)) or family_result.get(key, -1) < 0:
                    errors.append(f"{prefix}.{key}: must be a non-negative integer")
            if (
                _is_int(family_result.get("validCandidates"))
                and _is_int(family_result.get("invalidCandidates"))
                and _is_int(family_result.get("totalCandidates"))
                and family_result["validCandidates"] + family_result["invalidCandidates"]
                != family_result["totalCandidates"]
            ):
                errors.append(f"{prefix}.totalCandidates: must equal valid + invalid")
        for family in BANK_FAMILIES:
            if family not in by_family:
                errors.append(f"familyResults: missing family {family}")

        if candidates_structurally_valid and not errors:
            for family, family_result in by_family.items():
                bank_items = [
                    c
                    for c in candidates
                    if c["family"] == family and not c["isOracleAlternative"]
                ]
                valid_items = [c for c in bank_items if c["validPath"]]
                invalid_items = [c for c in bank_items if not c["validPath"]]
                expected_valid = len(valid_items)
                expected_invalid = len(invalid_items)
                if family_result["validCandidates"] != expected_valid:
                    errors.append(
                        f"familyResults[{family}].validCandidates: expected {expected_valid}"
                    )
                if family_result["invalidCandidates"] != expected_invalid:
                    errors.append(
                        f"familyResults[{family}].invalidCandidates: expected {expected_invalid}"
                    )
                if family_result["totalCandidates"] != len(bank_items):
                    errors.append(
                        f"familyResults[{family}].totalCandidates: expected {len(bank_items)}"
                    )
                scored = [c for c in valid_items if c["deltaForwardVsReference"] is not None]
                best = max(scored, key=lambda c: c["deltaForwardVsReference"]) if scored else None
                if best is None:
                    if family_result["bankSearchScore"] is not None:
                        errors.append(
                            f"familyResults[{family}].bankSearchScore: expected null"
                        )
                    if family_result["bestCandidateId"] is not None:
                        errors.append(
                            f"familyResults[{family}].bestCandidateId: expected null"
                        )
                else:
                    if family_result["bestCandidateId"] != best["candidateId"]:
                        errors.append(
                            f"familyResults[{family}].bestCandidateId: expected {best['candidateId']!r}"
                        )
                    if not _is_number(family_result["bankSearchScore"]) or abs(
                        family_result["bankSearchScore"] - best["deltaForwardVsReference"]
                    ) > 1e-6:
                        errors.append(
                            f"familyResults[{family}].bankSearchScore: does not match best candidate"
                        )
                    if family_result["bestSdkWordIndex"] != best["sdkWordIndex"]:
                        errors.append(
                            f"familyResults[{family}].bestSdkWordIndex: does not match best candidate"
                        )

    if "decoderHypothesis" in record and record["decoderHypothesis"] is not None:
        dh = record["decoderHypothesis"]
        prefix = "record.decoderHypothesis"
        if not isinstance(dh, dict):
            errors.append(f"{prefix}: must be an object or null")
        else:
            _require_keys(
                dh,
                (
                    "version",
                    "recordId",
                    "surah",
                    "ayah",
                    "exactMatch",
                    "ambiguousAlignment",
                    "tiedStepCount",
                    "editDistance",
                    "referenceUnitCount",
                    "decodedUnitCount",
                    "substitutions",
                    "omissions",
                    "insertions",
                    "filteredNonAcousticCount",
                    "leadingInsertions",
                    "changedWords",
                    "edits",
                ),
                prefix,
                errors,
            )
            if dh.get("version") != "decoder-hyp-v1":
                errors.append(f"{prefix}.version: unsupported version {dh.get('version')!r}")
            if record.get("recordId") is not None and dh.get("recordId") != record.get("recordId"):
                errors.append(f"{prefix}.recordId: must match parent recordId")
            if dh.get("surah") != record.get("surah") or dh.get("ayah") != record.get("ayah"):
                errors.append(f"{prefix}: surah/ayah must match parent record")
            for bkey in ("exactMatch", "ambiguousAlignment"):
                if not isinstance(dh.get(bkey), bool):
                    errors.append(f"{prefix}.{bkey}: must be boolean")
            for ikey in (
                "tiedStepCount",
                "editDistance",
                "referenceUnitCount",
                "decodedUnitCount",
                "substitutions",
                "omissions",
                "insertions",
                "filteredNonAcousticCount",
                "leadingInsertions",
            ):
                if not _is_int(dh.get(ikey)) or dh.get(ikey, -1) < 0:
                    errors.append(f"{prefix}.{ikey}: must be a non-negative integer")
            if all(
                _is_int(dh.get(k))
                for k in ("editDistance", "substitutions", "omissions", "insertions")
            ):
                if dh["editDistance"] != dh["substitutions"] + dh["omissions"] + dh["insertions"]:
                    errors.append(f"{prefix}.editDistance: must equal substitutions + omissions + insertions")
                if isinstance(dh.get("exactMatch"), bool) and dh["exactMatch"] != (dh["editDistance"] == 0):
                    errors.append(f"{prefix}.exactMatch: inconsistent with editDistance")
            if isinstance(dh.get("ambiguousAlignment"), bool) and _is_int(dh.get("tiedStepCount")):
                if dh["ambiguousAlignment"] != (dh["tiedStepCount"] > 0):
                    errors.append(f"{prefix}.ambiguousAlignment: inconsistent with tiedStepCount")
            if not isinstance(dh.get("changedWords"), list):
                errors.append(f"{prefix}.changedWords: must be an array")
            if not isinstance(dh.get("edits"), list):
                errors.append(f"{prefix}.edits: must be an array")
            else:
                for eidx, step in enumerate(dh["edits"]):
                    if not isinstance(step, dict) or step.get("op") not in ("SUBSTITUTE", "OMIT", "INSERT"):
                        errors.append(f"{prefix}.edits[{eidx}].op: must be SUBSTITUTE, OMIT, or INSERT")

    if "error" in record:
        error = record.get("error")
        if not isinstance(error, dict):
            errors.append("record.error: must be an object when present")
        else:
            if error.get("code") is not None and not isinstance(error.get("code"), str):
                errors.append("record.error.code: must be string or null")
            if error.get("message") is not None and not isinstance(error.get("message"), str):
                errors.append("record.error.message: must be string or null")
            warnings.append("record_error_present")

    return errors, warnings


def _summarize_record(
    record: dict[str, Any],
    warnings: list[str],
    label_info: dict[str, Any] | None,
) -> dict[str, Any]:
    reference = record["reference"]
    normalization = record["normalization"]
    candidates = record["candidates"]
    family_results = record["familyResults"]
    bank_candidates = [c for c in candidates if not c["isOracleAlternative"]]
    oracle_candidates = [c for c in candidates if c["isOracleAlternative"]]
    invalid_candidates = [c for c in candidates if not c["validPath"]]
    valid_bank = [c for c in bank_candidates if c["validPath"]]
    valid_oracle = [c for c in oracle_candidates if c["validPath"]]

    bank_family_rows = []
    for family in BANK_FAMILIES:
        entry = next(f for f in family_results if f["family"] == family)
        bank_family_rows.append(
            {
                "family": family,
                "bankSearchScore": entry["bankSearchScore"],
                "bestCandidateId": entry["bestCandidateId"],
                "bestSdkWordIndex": entry["bestSdkWordIndex"],
                "validCandidates": entry["validCandidates"],
                "invalidCandidates": entry["invalidCandidates"],
                "totalCandidates": entry["totalCandidates"],
            }
        )
    scored_families = [
        f for f in bank_family_rows if f["bankSearchScore"] is not None
    ]
    best_family = (
        max(scored_families, key=lambda f: f["bankSearchScore"])
        if scored_families
        else None
    )
    best_bank_candidate = (
        max(valid_bank, key=lambda c: c["deltaForwardVsReference"])
        if valid_bank and reference["validPath"]
        else None
    )

    oracle_rows = [
        {
            "candidateId": c["candidateId"],
            "family": c["family"],
            "validPath": c["validPath"],
            "sdkWordIndex": c["sdkWordIndex"],
            "sourceSurah": c["sourceSurah"],
            "sourceAyah": c["sourceAyah"],
            "sourceWordIndex": c.get("sourceWordIndex"),
            "tokenCount": c["tokenCount"],
            "forwardLogScore": c["forwardLogScore"],
            "viterbiLogScore": c["viterbiLogScore"],
            "deltaForwardVsReference": c["deltaForwardVsReference"],
            "failureCode": c["failureCode"],
            "failureMessage": c["failureMessage"],
        }
        for c in oracle_candidates
    ]
    oracle_rows.sort(
        key=lambda c: (
            c["forwardLogScore"] is None,
            -(c["forwardLogScore"] or 0.0),
            c["candidateId"],
        )
    )

    duration_ms = int(record["frameCount"]) * int(record["frameMs"])
    return {
        "recordId": record.get("recordId"),
        "sessionId": record.get("sessionId"),
        "takeKey": record.get("takeKey"),
        "takeId": record["takeId"],
        "surah": record["surah"],
        "ayah": record["ayah"],
        "recordedAtMs": record["recordedAtMs"],
        "scoringVersion": record["scoringVersion"],
        "experimentConfigId": record["experimentConfigId"],
        "bankId": record["bankId"],
        "sdkWordCount": record["sdkWordCount"],
        "frameCount": record["frameCount"],
        "frameMs": record["frameMs"],
        "durationMs": duration_ms,
        "durationSeconds": round(duration_ms / 1000.0, 3),
        "humanLabel": label_info["label"] if label_info else None,
        "humanConfirmed": True if label_info else False,
        "expectedFamily": label_info.get("expectedFamily") if label_info else None,
        "normalized": normalization["normalized"],
        "normalization": dict(normalization),
        "warnings": list(warnings),
        "reference": dict(reference),
        "bankSearch": {
            "candidateCount": len(bank_candidates),
            "validCandidateCount": len(valid_bank),
            "invalidCandidateCount": len(bank_candidates) - len(valid_bank),
            "families": bank_family_rows,
            "preferredFamily": best_family["family"] if best_family else None,
            "bestCandidateId": (
                best_bank_candidate["candidateId"] if best_bank_candidate else None
            ),
            "bestScore": (
                best_bank_candidate["deltaForwardVsReference"]
                if best_bank_candidate
                else None
            ),
        },
        "oracleAlternatives": {
            "candidateCount": len(oracle_candidates),
            "validCandidateCount": len(valid_oracle),
            "invalidCandidateCount": len(oracle_candidates) - len(valid_oracle),
            "candidates": oracle_rows,
        },
        "decoderHypothesis": record.get("decoderHypothesis"),
        "invalidCandidates": [
            {
                "candidateId": c["candidateId"],
                "family": c["family"],
                "isOracleAlternative": c["isOracleAlternative"],
                "failureCode": c["failureCode"],
                "failureMessage": c["failureMessage"],
            }
            for c in invalid_candidates
        ],
    }


def _split_confirmed_labels(
    confirmed_labels: dict[Any, dict[str, Any]],
) -> tuple[
    dict[int, dict[str, Any]],
    dict[str, dict[str, Any]],
    dict[str, dict[str, Any]],
]:
    legacy: dict[int, dict[str, Any]] = {}
    by_record_id: dict[str, dict[str, Any]] = {}
    by_take_key: dict[str, dict[str, Any]] = {}
    for key, info in confirmed_labels.items():
        if isinstance(key, bool):
            continue
        if isinstance(key, int):
            legacy[key] = info
        elif isinstance(key, tuple) and len(key) == 2:
            kind, value = key
            if kind == "recordId" and _is_nonempty_str(value):
                by_record_id[value] = info
            elif kind == "takeKey" and _is_nonempty_str(value):
                by_take_key[value] = info
    return legacy, by_record_id, by_take_key


def _label_matches_record(entry: Any, record: dict[str, Any]) -> bool:
    if not isinstance(entry, dict):
        return False
    if record.get("recordId") is None:
        return (
            entry.get("recordId") is None
            and entry.get("takeKey") is None
            and entry.get("takeId") == record.get("takeId")
        )
    if entry.get("recordId") is not None:
        return entry["recordId"] == record.get("recordId")
    if entry.get("takeKey") is not None:
        return entry["takeKey"] == record.get("takeKey")
    return False


def evaluate_records(
    records_with_lines: list[tuple[int, str, Any]],
    confirmed_labels: dict[Any, dict[str, Any]],
    unconfirmed_labels: list[dict[str, Any]],
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    (
        legacy_confirmed,
        record_id_confirmed,
        take_key_confirmed,
    ) = _split_confirmed_labels(confirmed_labels)
    errors_out: list[dict[str, Any]] = []
    summaries: list[dict[str, Any]] = []
    warnings_by_line: dict[int, list[str]] = {}
    for line_number, raw_text, record in records_with_lines:
        errors, warnings = _validate_record(record)
        if errors:
            errors_out.append(
                {
                    "line": line_number,
                    "takeId": record.get("takeId") if isinstance(record, dict) else None,
                    "errors": errors,
                }
            )
            continue
        warnings_by_line[line_number] = warnings
        take_id = record["takeId"]
        record_id = record.get("recordId")
        if record_id is None:
            # Bare takeId labels are only valid for legacy records without recordId.
            label_info = legacy_confirmed.get(take_id)
        else:
            # Modern precedence: exact recordId > recording-level takeKey.
            label_info = record_id_confirmed.get(record_id)
            if label_info is None:
                take_key = record.get("takeKey")
                if isinstance(take_key, str):
                    label_info = take_key_confirmed.get(take_key)
        if label_info is None and any(
            _label_matches_record(entry, record) for entry in unconfirmed_labels
        ):
            warnings.append("label_unconfirmed")
        if record["normalization"]["normalized"] is False:
            warnings.append("scores_unnormalized")
        summaries.append(_summarize_record(record, warnings, label_info))

    # Separate modern identity records (keyed by unique recordId) from legacy records
    # lacking sessionId/takeKey/recordId (never invent historical identities).
    seen_record_ids: set[str] = set()
    legacy_counts: dict[int, int] = {}
    for summary in summaries:
        if summary["recordId"] is None:
            tid = summary["takeId"]
            legacy_counts[tid] = legacy_counts.get(tid, 0) + 1

    ambiguous_legacy_take_ids = sorted(
        tid for tid, count in legacy_counts.items() if count > 1
    )
    ambiguous_legacy_set = set(ambiguous_legacy_take_ids)
    ambiguous_legacy_duplicates: list[dict[str, Any]] = []
    seen_legacy_take_ids: set[int] = set()

    for summary in list(summaries):
        record_id = summary["recordId"]
        if record_id is not None:
            if record_id in seen_record_ids:
                errors_out.append(
                    {
                        "line": None,
                        "takeId": summary["takeId"],
                        "recordId": record_id,
                        "errors": [f"duplicate recordId {record_id!r} in experiment records"],
                    }
                )
                summaries.remove(summary)
            else:
                seen_record_ids.add(record_id)
        else:
            take_id = summary["takeId"]
            if take_id in ambiguous_legacy_set:
                if "ambiguous_legacy_duplicate_take_id" not in summary["warnings"]:
                    summary["warnings"].append("ambiguous_legacy_duplicate_take_id")
                if take_id in seen_legacy_take_ids:
                    ambiguous_legacy_duplicates.append(
                        {
                            "takeId": take_id,
                            "surah": summary["surah"],
                            "ayah": summary["ayah"],
                            "recordedAtMs": summary["recordedAtMs"],
                        }
                    )
                    errors_out.append(
                        {
                            "line": None,
                            "takeId": take_id,
                            "errors": [
                                "duplicate takeId in legacy experiment records (ambiguous without sessionId/recordId)"
                            ],
                        }
                    )
                    summaries.remove(summary)
                else:
                    seen_legacy_take_ids.add(take_id)

    # Exclude ambiguous legacy records from aggregate groups and false-positive counts.
    aggregatable_summaries = [
        s
        for s in summaries
        if not (s["recordId"] is None and s["takeId"] in ambiguous_legacy_set)
    ]

    groups: dict[str, dict[str, Any]] = {}
    for summary in aggregatable_summaries:
        label = summary["humanLabel"]
        if label is None:
            continue
        group = groups.setdefault(
            label,
            {
                "label": label,
                "takeCount": 0,
                "takeIds": [],
                "recordIds": [],
                "takeKeys": set(),
                "durationMs": [],
                "normalizedCount": 0,
                "unnormalizedCount": 0,
                "invalidCandidateCount": 0,
                "oracleAlternativeCount": 0,
                "oracleForwardScores": [],
                "referenceForwardScores": [],
                "familyBestScores": {family: [] for family in BANK_FAMILIES},
            },
        )
        group["takeCount"] += 1
        group["takeIds"].append(summary["takeId"])
        if summary["recordId"] is not None:
            group["recordIds"].append(summary["recordId"])
        if summary["takeKey"] is not None:
            group["takeKeys"].add(summary["takeKey"])
        group["durationMs"].append(summary["durationMs"])
        if summary["normalized"]:
            group["normalizedCount"] += 1
        else:
            group["unnormalizedCount"] += 1
        group["invalidCandidateCount"] += len(summary["invalidCandidates"])
        group["oracleAlternativeCount"] += summary["oracleAlternatives"]["candidateCount"]
        for oracle_row in summary["oracleAlternatives"]["candidates"]:
            if oracle_row["validPath"] and _is_number(oracle_row["forwardLogScore"]):
                group["oracleForwardScores"].append(oracle_row["forwardLogScore"])
        ref_summary = summary["reference"]
        if ref_summary["validPath"] and _is_number(ref_summary["forwardLogScore"]):
            group["referenceForwardScores"].append(ref_summary["forwardLogScore"])
        for family_row in summary["bankSearch"]["families"]:
            if family_row["bankSearchScore"] is not None:
                group["familyBestScores"][family_row["family"]].append(
                    family_row["bankSearchScore"]
                )

    group_output: dict[str, Any] = {}
    for label in sorted(groups):
        group = groups[label]
        durations = group["durationMs"]
        group_output[label] = {
            "label": label,
            "takeCount": group["takeCount"],
            "takeIds": sorted(group["takeIds"]),
            "recordIds": sorted(group["recordIds"]),
            "takeKeys": sorted(group["takeKeys"]),
            "durationMs": {
                "min": min(durations),
                "max": max(durations),
                "mean": round(statistics.fmean(durations), 3),
            },
            "normalizedCount": group["normalizedCount"],
            "unnormalizedCount": group["unnormalizedCount"],
            "invalidCandidateCount": group["invalidCandidateCount"],
            "oracleAlternativeCount": group["oracleAlternativeCount"],
            "referenceValidForwardLogScore": {
                "count": len(group["referenceForwardScores"]),
                "min": min(group["referenceForwardScores"]) if group["referenceForwardScores"] else None,
                "max": max(group["referenceForwardScores"]) if group["referenceForwardScores"] else None,
                "mean": (
                    round(statistics.fmean(group["referenceForwardScores"]), 6)
                    if group["referenceForwardScores"]
                    else None
                ),
            },
            "oracleValidCandidateForwardLogScore": {
                "count": len(group["oracleForwardScores"]),
                "min": min(group["oracleForwardScores"]) if group["oracleForwardScores"] else None,
                "max": max(group["oracleForwardScores"]) if group["oracleForwardScores"] else None,
                "mean": (
                    round(statistics.fmean(group["oracleForwardScores"]), 6)
                    if group["oracleForwardScores"]
                    else None
                ),
            },
            "familyBestScores": {
                family: {
                    "count": len(scores),
                    "min": min(scores) if scores else None,
                    "max": max(scores) if scores else None,
                    "mean": round(statistics.fmean(scores), 6) if scores else None,
                }
                for family, scores in group["familyBestScores"].items()
            },
        }

    false_positive_observations = []
    for summary in aggregatable_summaries:
        best_score = summary["bankSearch"]["bestScore"]
        if best_score is None or best_score < 0.0:
            continue
        best_family = summary["bankSearch"]["preferredFamily"]
        expected = summary["expectedFamily"]
        observation = {
            "takeId": summary["takeId"],
            "recordId": summary["recordId"],
            "takeKey": summary["takeKey"],
            "surah": summary["surah"],
            "ayah": summary["ayah"],
            "humanLabel": summary["humanLabel"],
            "humanConfirmed": summary["humanConfirmed"],
            "expectedFamily": expected,
            "preferredBankFamily": best_family,
            "bestCandidateId": summary["bankSearch"]["bestCandidateId"],
            "bankSearchScore": best_score,
            "referenceForwardLogScore": summary["reference"]["forwardLogScore"],
            "matchesExpectedFamily": (
                best_family == expected if expected is not None else None
            ),
            "note": (
                "Descriptive observation only: a valid bank-search candidate has "
                "deltaForwardVsReference >= 0.0. No calibrated threshold is derived."
            ),
        }
        false_positive_observations.append(observation)

    valid_summaries = summaries
    all_candidates_count = sum(
        s["bankSearch"]["candidateCount"] + s["oracleAlternatives"]["candidateCount"]
        for s in valid_summaries
    )
    valid_candidates = sum(
        s["bankSearch"]["validCandidateCount"]
        + s["oracleAlternatives"]["validCandidateCount"]
        for s in valid_summaries
    )
    invalid_candidates = sum(len(s["invalidCandidates"]) for s in valid_summaries)
    oracle_candidates = sum(
        s["oracleAlternatives"]["candidateCount"] for s in valid_summaries
    )
    bank_candidates = sum(s["bankSearch"]["candidateCount"] for s in valid_summaries)
    normalized_count = sum(1 for s in valid_summaries if s["normalized"])
    legacy_valid_summaries = [s for s in valid_summaries if s["recordId"] is None]
    legacy_valid_ids = {s["takeId"] for s in legacy_valid_summaries}
    valid_record_ids = {
        s["recordId"] for s in valid_summaries if s["recordId"] is not None
    }
    valid_take_keys = {
        s["takeKey"] for s in valid_summaries if s["takeKey"] is not None
    }
    labeled_record_count = sum(1 for s in valid_summaries if s["humanConfirmed"])
    unlabeled_record_count = len(valid_summaries) - labeled_record_count
    labels_missing_take = sorted(set(legacy_confirmed) - legacy_valid_ids)
    labels_missing_record_ids = sorted(set(record_id_confirmed) - valid_record_ids)
    labels_missing_take_keys = sorted(set(take_key_confirmed) - valid_take_keys)
    unconfirmed_record_count = sum(
        1 for s in valid_summaries if "label_unconfirmed" in s["warnings"]
    )
    aggregate = {
        "evaluator": {
            "version": EVALUATOR_VERSION,
            "supportedScoringVersions": sorted(SUPPORTED_SCORING_VERSIONS),
            "rawRecordsModified": False,
            "candidateGeneration": "none; candidates are read verbatim from input records",
            "thresholdPolicy": "No calibrated threshold is derived; score comparisons are descriptive raw log-probability deltas only.",
        },
        "summary": {
            "totalRecords": len(valid_summaries) + len(errors_out),
            "validRecords": len(valid_summaries),
            "invalidRecords": len(errors_out),
            "normalizedRecords": normalized_count,
            "unnormalizedRecords": len(valid_summaries) - normalized_count,
            "totalCandidates": all_candidates_count,
            "bankSearchCandidates": bank_candidates,
            "oracleAlternativeCandidates": oracle_candidates,
            "validCandidates": valid_candidates,
            "invalidCandidates": invalid_candidates,
            "labeledRecords": labeled_record_count,
            "unlabeledRecords": unlabeled_record_count,
            "unconfirmedLabelRecords": unconfirmed_record_count,
            "labelsMissingTakeIds": labels_missing_take,
            "labelsMissingRecordIds": labels_missing_record_ids,
            "labelsMissingTakeKeys": labels_missing_take_keys,
            "ambiguousLegacyTakeIds": ambiguous_legacy_take_ids,
            "ambiguousLegacyDuplicateCount": len(ambiguous_legacy_duplicates),
        },
        "records": valid_summaries,
        "groups": group_output,
        "falsePositiveObservations": false_positive_observations,
        "ambiguousLegacyDuplicates": ambiguous_legacy_duplicates,
        "errors": errors_out,
    }
    return aggregate, errors_out


def _parse_label_entries(raw: Any) -> list[dict[str, Any]]:
    if isinstance(raw, list):
        return raw
    if isinstance(raw, dict):
        if isinstance(raw.get("takes"), list):
            return raw["takes"]
        if isinstance(raw.get("labels"), list):
            return raw["labels"]
        entries = []
        for key, value in raw.items():
            if isinstance(value, str):
                entries.append({"takeId": key, "label": value, "humanConfirmed": False})
            elif isinstance(value, dict):
                entry = dict(value)
                entry.setdefault("takeId", key)
                entries.append(entry)
        return entries
    return []


def load_labels(
    path: str | None,
) -> tuple[dict[Any, dict[str, Any]], list[dict[str, Any]], list[str]]:
    """Load human labels.

    ``confirmed`` uses legacy integer ``takeId`` keys for bare takeId labels
    (strictly legacy records) and typed tuple keys ``("recordId", value)`` /
    ``("takeKey", value)`` for modern identity records.
    """
    if path is None:
        return {}, [], []
    errors: list[str] = []
    try:
        text = Path(path).read_text(encoding="utf-8")
    except OSError as exc:
        return {}, [], [f"labels: cannot read {path}: {exc}"]
    entries: list[Any]
    try:
        entries = _parse_label_entries(strict_json_loads(text))
    except (JsonParseError, json.JSONDecodeError):
        entries = []
        for line_no, line in enumerate(text.splitlines(), 1):
            if not line.strip():
                continue
            try:
                entries.append(strict_json_loads(line))
            except (JsonParseError, json.JSONDecodeError) as exc:
                errors.append(f"labels line {line_no}: invalid JSON: {exc}")

    confirmed: dict[Any, dict[str, Any]] = {}
    unconfirmed: list[dict[str, Any]] = []
    seen_identity_keys: set[tuple[str, Any]] = set()
    for index, entry in enumerate(entries, 1):
        prefix = f"labels[{index}]"
        if not isinstance(entry, dict):
            errors.append(f"{prefix}: must be an object")
            continue
        raw_record_id = entry.get("recordId", entry.get("record_id"))
        raw_take_key = entry.get("takeKey", entry.get("take_key"))
        raw_take_id = entry.get("takeId", entry.get("take_id"))
        has_record_id = "recordId" in entry or "record_id" in entry
        has_take_key = "takeKey" in entry or "take_key" in entry
        has_take_id = "takeId" in entry or "take_id" in entry

        record_id: str | None = None
        take_key: str | None = None
        take_id: int | None = None
        if has_record_id:
            if not _is_nonempty_str(raw_record_id):
                errors.append(f"{prefix}.recordId: must be a non-empty string")
                continue
            record_id = raw_record_id.strip()
        if has_take_key:
            if not _is_nonempty_str(raw_take_key):
                errors.append(f"{prefix}.takeKey: must be a non-empty string")
                continue
            take_key = raw_take_key.strip()
        if has_take_id:
            parsed_take_id = raw_take_id
            if isinstance(parsed_take_id, str) and parsed_take_id.strip().lstrip("-").isdigit():
                parsed_take_id = int(parsed_take_id)
            if not _is_int(parsed_take_id):
                errors.append(f"{prefix}.takeId: must be an integer")
                continue
            take_id = int(parsed_take_id)
        if record_id is None and take_key is None and take_id is None:
            errors.append(f"{prefix}: must provide recordId, takeKey, or takeId")
            continue

        if record_id is not None:
            identity_kind, identity_value = "recordId", record_id
            confirmed_key: Any = ("recordId", record_id)
        elif take_key is not None:
            identity_kind, identity_value = "takeKey", take_key
            confirmed_key = ("takeKey", take_key)
        else:
            identity_kind, identity_value = "takeId", take_id
            confirmed_key = take_id
        identity_key = (identity_kind, identity_value)
        if identity_key in seen_identity_keys:
            errors.append(
                f"{prefix}.{identity_kind}: duplicate label for {identity_kind} {identity_value!r}"
            )
            continue

        label = entry.get("humanLabel", entry.get("label"))
        if not _is_nonempty_str(label):
            errors.append(f"{prefix}.label: must be a non-empty string")
            continue
        expected = entry.get("expectedFamily")
        if expected is not None:
            if not isinstance(expected, str) or expected.strip().upper() not in EXPECTED_FAMILY_LABELS:
                errors.append(
                    f"{prefix}.expectedFamily: must be one of {sorted(EXPECTED_FAMILY_LABELS)}"
                )
                continue
            expected = expected.strip().upper()
            if expected == "NONE":
                expected = "REFERENCE"
        seen_identity_keys.add(identity_key)
        info = {
            "takeId": take_id,
            "recordId": record_id,
            "takeKey": take_key,
            "label": label.strip(),
            "expectedFamily": expected,
            "humanConfirmed": entry.get("humanConfirmed") is True,
            "notes": entry.get("notes"),
        }
        if info["humanConfirmed"]:
            confirmed[confirmed_key] = info
        else:
            unconfirmed.append(info)
    return confirmed, unconfirmed, errors


def load_experiment_records(path: str) -> tuple[list[tuple[int, str, Any]], list[dict[str, Any]]]:
    records: list[tuple[int, str, Any]] = []
    errors: list[dict[str, Any]] = []
    try:
        text = Path(path).read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise ValueError(f"cannot read experiment input {path}: {exc}") from exc
    for line_no, raw_line in enumerate(text.splitlines(), 1):
        if not raw_line.strip():
            continue
        try:
            record = strict_json_loads(raw_line)
        except (JsonParseError, json.JSONDecodeError) as exc:
            errors.append(
                {"line": line_no, "takeId": None, "errors": [f"invalid JSON: {exc}"]}
            )
            continue
        records.append((line_no, raw_line, record))
    return records, errors


def format_table(aggregate: dict[str, Any]) -> str:
    lines = [
        "Whole-take experiment evaluation (descriptive only; no calibrated threshold)",
        "-" * 112,
        "take  verse    dur(s)  norm  label              best_bank    delta      valid/invalid  oracle  issues",
    ]
    for row in aggregate["records"]:
        best = row["bankSearch"]["preferredFamily"] or "-"
        score = row["bankSearch"]["bestScore"]
        score_text = f"{score:.4f}" if isinstance(score, (int, float)) else "-"
        valid_counts = (
            row["bankSearch"]["validCandidateCount"]
            + row["oracleAlternatives"]["validCandidateCount"]
        )
        invalid_counts = (
            row["bankSearch"]["invalidCandidateCount"]
            + row["oracleAlternatives"]["invalidCandidateCount"]
        )
        issues = []
        if not row["normalized"]:
            issues.append("unnormalized")
        if row["invalidCandidates"]:
            issues.append(f"invalid={len(row['invalidCandidates'])}")
        if row["warnings"]:
            issues.extend(w for w in row["warnings"] if w not in ("scores_unnormalized",))
        issue_text = ",".join(dict.fromkeys(issues)) if issues else "ok"
        label = row["humanLabel"] or "-"
        lines.append(
            f"{row['takeId']:<4}  {row['surah']}:{row['ayah']:<4}  "
            f"{row['durationSeconds']:<6.2f}  {'ok' if row['normalized'] else 'NO':<4}  "
            f"{label[:18]:<18}  {best:<11}  {score_text:<9}  "
            f"{valid_counts}/{invalid_counts:<12}  "
            f"{row['oracleAlternatives']['candidateCount']:<6}  {issue_text}"
        )
    summary = aggregate["summary"]
    lines.extend(
        [
            "-" * 112,
            f"records valid={summary['validRecords']} invalid={summary['invalidRecords']} "
            f"normalized={summary['normalizedRecords']} unnormalized={summary['unnormalizedRecords']} "
            f"bank_candidates={summary['bankSearchCandidates']} "
            f"oracle_candidates={summary['oracleAlternativeCandidates']} "
            f"invalid_candidates={summary['invalidCandidates']}",
            f"human-confirmed labels={summary['labeledRecords']} "
            f"unlabeled={summary['unlabeledRecords']} "
            f"unconfirmed={summary['unconfirmedLabelRecords']}",
            f"zero/positive-delta bank candidate observations={len(aggregate['falsePositiveObservations'])}",
        ]
    )
    if aggregate["groups"]:
        lines.append("Groups (human-confirmed labels):")
        for label, group in aggregate["groups"].items():
            lines.append(
                f"  {label}: takes={group['takeCount']} ids={group['takeIds']} "
                f"duration_ms_mean={group['durationMs']['mean']} "
                f"normalized={group['normalizedCount']} unnormalized={group['unnormalizedCount']} "
                f"invalid_candidates={group['invalidCandidateCount']} "
                f"oracle_candidates={group['oracleAlternativeCount']}"
            )
    if aggregate["errors"]:
        lines.append("Validation errors:")
        for err in aggregate["errors"]:
            where = f"line {err['line']}" if err.get("line") else f"takeId {err.get('takeId')}"
            for item in err["errors"]:
                lines.append(f"  {where}: {item}")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Validate and evaluate TajweedFormer whole-take JSONL experiments (read-only)."
    )
    parser.add_argument("--input", required=True, help="Path to whole_take_results.jsonl")
    parser.add_argument(
        "--labels",
        help="Optional JSON/JSONL human labels: recordId/takeKey/takeId, label, humanConfirmed/strict, optional expectedFamily",
    )
    parser.add_argument("--output-json", help="Write machine-readable aggregate report here")
    parser.add_argument("--output-table", help="Write text table here instead of stdout")
    args = parser.parse_args(argv)

    input_path = Path(args.input)
    if args.output_json and Path(args.output_json).resolve() == input_path.resolve():
        parser.error("--output-json must not overwrite the raw experiment input")
    if args.output_table and Path(args.output_table).resolve() == input_path.resolve():
        parser.error("--output-table must not overwrite the raw experiment input")

    try:
        input_bytes = input_path.read_bytes()
    except OSError as exc:
        print(f"ERROR: cannot read {input_path}: {exc}", file=sys.stderr)
        return 2
    input_sha256 = hashlib.sha256(input_bytes).hexdigest()
    records_with_lines, parse_errors = load_experiment_records(str(input_path))
    confirmed_labels, unconfirmed_labels, label_errors = load_labels(args.labels)
    aggregate, _record_errors = evaluate_records(
        records_with_lines, confirmed_labels, unconfirmed_labels
    )
    record_errors = list(aggregate["errors"])
    aggregate["errors"] = parse_errors + record_errors
    if parse_errors:
        aggregate["summary"]["invalidRecords"] += len(parse_errors)
        aggregate["summary"]["totalRecords"] += len(parse_errors)
    if label_errors:
        aggregate["labelErrors"] = label_errors
    aggregate["input"] = {
        "path": str(input_path),
        "bytes": len(input_bytes),
        "sha256": input_sha256,
        "recordLines": len(records_with_lines),
        "rawRecordsModified": False,
    }
    if args.labels:
        try:
            label_bytes = Path(args.labels).read_bytes()
            aggregate["labels"] = {
                "path": str(args.labels),
                "bytes": len(label_bytes),
                "sha256": hashlib.sha256(label_bytes).hexdigest(),
            }
        except OSError:
            pass
    try:
        after_sha256 = hashlib.sha256(input_path.read_bytes()).hexdigest()
        aggregate["input"]["rawInputPreserved"] = after_sha256 == input_sha256
    except OSError:
        aggregate["input"]["rawInputPreserved"] = False

    table = format_table(aggregate)
    if args.output_table:
        Path(args.output_table).write_text(table + "\n", encoding="utf-8")
    else:
        print(table)
    if args.output_json:
        Path(args.output_json).write_text(
            json.dumps(aggregate, indent=2, sort_keys=False, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
    has_errors = bool(aggregate["errors"] or label_errors)
    if not aggregate["input"]["rawInputPreserved"]:
        print("ERROR: raw input changed during evaluation", file=sys.stderr)
        return 2
    return 1 if has_errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
