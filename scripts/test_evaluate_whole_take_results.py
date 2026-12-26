#!/usr/bin/env python3
"""Standard-library tests for the whole-take JSONL experiment evaluator."""

from __future__ import annotations

import copy
import hashlib
import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("evaluate_whole_take_results.py")
_spec = importlib.util.spec_from_file_location("evaluate_whole_take_results", SCRIPT)
evaluator = importlib.util.module_from_spec(_spec)
assert _spec and _spec.loader
_spec.loader.exec_module(evaluator)


def candidate(
    candidate_id: str,
    family: str,
    *,
    oracle: bool = False,
    sdk_word_index: int | None = 1,
    token_count: int = 8,
    valid: bool = True,
    fwd: float | None = -9.5,
    vit: float | None = -9.8,
    delta: float | None = 0.5,
) -> dict:
    return {
        "candidateId": candidate_id,
        "family": family,
        "isOracleAlternative": oracle,
        "sdkWordIndex": sdk_word_index,
        "sourceSurah": 1,
        "sourceAyah": 1,
        "sourceWordIndex": None,
        "tokenCount": token_count,
        "validPath": valid,
        "failureCode": None if valid else "NO_VALID_PATH",
        "failureMessage": None if valid else "Does not fit the take.",
        "forwardLogScore": fwd if valid else None,
        "viterbiLogScore": vit if valid else None,
        "deltaForwardVsReference": delta if valid else None,
    }


def family_entry(
    family: str,
    *,
    score: float | None,
    best_id: str | None,
    best_word_index: int | None,
    valid: int,
    invalid: int,
) -> dict:
    return {
        "family": family,
        "bankSearchScore": score,
        "bestCandidateId": best_id,
        "bestSdkWordIndex": best_word_index,
        "validCandidates": valid,
        "invalidCandidates": invalid,
        "totalCandidates": valid + invalid,
    }


def make_record(take_id: int = 1, *, normalized: bool = True) -> dict:
    return {
        "scoringVersion": "m1.3a-stage2-v1",
        "experimentConfigId": "whole_take_default",
        "recordedAtMs": 123456789,
        "takeId": take_id,
        "surah": 1,
        "ayah": 1,
        "sdkWordCount": 3,
        "bankId": "default_structural_bank",
        "frameCount": 10,
        "classCount": 38,
        "frameMs": 20,
        "blankToken": 0,
        "wordBarToken": 1,
        "deduplicatedCount": 0,
        "normalization": {
            "normalized": normalized,
            "maxAbsRowSumError": 1e-7 if normalized else 0.25,
            "tolerance": 1e-3,
            "scoreScaleLabel": "log_probabilities" if normalized else "unnormalized_log_potentials",
        },
        "reference": {
            "validPath": True,
            "failureCode": None,
            "failureMessage": None,
            "tokenCount": 8,
            "forwardLogScore": -10.0,
            "viterbiLogScore": -10.2,
        },
        "familyResults": [
            family_entry(
                "OMISSION",
                score=0.5,
                best_id="omit_w0",
                best_word_index=1,
                valid=1,
                invalid=0,
            ),
            family_entry(
                "REPETITION",
                score=None,
                best_id=None,
                best_word_index=None,
                valid=0,
                invalid=1,
            ),
            family_entry(
                "SUBSTITUTION",
                score=None,
                best_id=None,
                best_word_index=None,
                valid=0,
                invalid=0,
            ),
            family_entry(
                "WRONG_AYAH",
                score=-1.2,
                best_id="wrong_ayah_1_2",
                best_word_index=None,
                valid=1,
                invalid=0,
            ),
        ],
        "candidates": [
            candidate(
                "omit_w0",
                "OMISSION",
                sdk_word_index=1,
                token_count=6,
                fwd=-9.5,
                vit=-9.8,
                delta=0.5,
            ),
            candidate(
                "repeat_w1",
                "REPETITION",
                sdk_word_index=1,
                token_count=10,
                valid=False,
            ),
            candidate(
                "sub_w1_oracle_alt",
                "SUBSTITUTION",
                oracle=True,
                sdk_word_index=1,
                token_count=8,
                fwd=-8.0,
                vit=-8.5,
                delta=2.0,
            ),
            candidate(
                "wrong_ayah_1_2",
                "WRONG_AYAH",
                sdk_word_index=None,
                token_count=7,
                fwd=-11.2,
                vit=-11.5,
                delta=-1.2,
            ),
        ],
    }


def make_modern_record(take_id: int, session_id: str, record_id: str) -> dict:
    record = make_record(take_id)
    record["sessionId"] = session_id
    record["takeKey"] = f"{session_id}:{take_id}"
    record["recordId"] = record_id
    return record


def invalid_reference_record(take_id: int = 9) -> dict:
    record = make_record(take_id)
    record["reference"] = {
        "validPath": False,
        "failureCode": "NO_VALID_PATH",
        "failureMessage": "Reference does not fit the take.",
        "tokenCount": 8,
        "forwardLogScore": None,
        "viterbiLogScore": None,
    }
    record["candidates"] = [
        candidate(
            "omit_w0",
            "OMISSION",
            sdk_word_index=1,
            token_count=6,
            valid=True,
            fwd=-9.5,
            vit=-9.8,
            delta=None,
        )
    ]
    record["familyResults"] = [
        family_entry("OMISSION", score=None, best_id=None, best_word_index=None, valid=1, invalid=0),
        family_entry("REPETITION", score=None, best_id=None, best_word_index=None, valid=0, invalid=0),
        family_entry("SUBSTITUTION", score=None, best_id=None, best_word_index=None, valid=0, invalid=0),
        family_entry("WRONG_AYAH", score=None, best_id=None, best_word_index=None, valid=0, invalid=0),
    ]
    return record


class EvaluatorUnitTests(unittest.TestCase):
    def test_valid_record_passes_validation(self) -> None:
        modern = make_record()
        modern["sessionId"] = "sess-1"
        modern["takeKey"] = "sess-1:1"
        modern["recordId"] = "rec-1"
        errors, warnings = evaluator._validate_record(modern)
        self.assertEqual(errors, [])
        self.assertEqual(warnings, [])

    def test_legacy_record_without_source_word_index_validates_with_warning(self) -> None:
        record = make_record()
        for cand in record["candidates"]:
            cand.pop("sourceWordIndex", None)
        errors, warnings = evaluator._validate_record(record)
        self.assertEqual(errors, [])
        self.assertEqual(warnings, ["legacy_missing_identity", "legacy_missing_source_word_index"])
        aggregate, eval_errors = evaluator.evaluate_records([(1, "", record)], {}, [])
        self.assertEqual(eval_errors, [])
        self.assertEqual(aggregate["summary"]["validRecords"], 1)
        self.assertIn("legacy_missing_source_word_index", aggregate["records"][0]["warnings"])
        self.assertIsNone(aggregate["records"][0]["oracleAlternatives"]["candidates"][0]["sourceWordIndex"])

        bad = make_record()
        bad["candidates"][0]["sourceWordIndex"] = -1
        bad_errors, _ = evaluator._validate_record(bad)
        self.assertTrue(any("sourceWordIndex" in err for err in bad_errors))

    def test_invalid_reference_permits_valid_candidates_without_delta(self) -> None:
        errors, _ = evaluator._validate_record(invalid_reference_record())
        self.assertEqual(errors, [])

        bad = invalid_reference_record()
        bad["candidates"][0]["deltaForwardVsReference"] = 0.0
        errors, _ = evaluator._validate_record(bad)
        self.assertTrue(any("deltaForwardVsReference" in err for err in errors))

    def test_normalization_consistency_is_validated(self) -> None:
        bad = make_record()
        bad["normalization"]["maxAbsRowSumError"] = 0.1
        errors, _ = evaluator._validate_record(bad)
        self.assertTrue(any("maxAbsRowSumError" in err for err in errors))

        bad = make_record(normalized=False)
        bad["normalization"]["scoreScaleLabel"] = "log_probabilities"
        errors, _ = evaluator._validate_record(bad)
        self.assertTrue(any("scoreScaleLabel" in err for err in errors))

        bad = make_record(normalized=False)
        bad["normalization"]["maxAbsRowSumError"] = 0.0001
        errors, _ = evaluator._validate_record(bad)
        self.assertTrue(any("normalized" in err for err in errors))

    def test_candidate_contract_is_validated(self) -> None:
        bad = make_record()
        bad["candidates"][0]["deltaForwardVsReference"] = 0.4
        errors, _ = evaluator._validate_record(bad)
        self.assertTrue(any("does not equal forward - reference" in err for err in errors))

        bad = make_record()
        bad["candidates"][0]["failureCode"] = "SHOULD_BE_NULL"
        errors, _ = evaluator._validate_record(bad)
        self.assertTrue(any("validPath=true requires null failure" in err for err in errors))

        bad = make_record()
        bad["candidates"][1]["failureCode"] = None
        errors, _ = evaluator._validate_record(bad)
        self.assertTrue(any("invalidPath requires a non-empty code" in err for err in errors))

        bad = make_record()
        bad["candidates"][1]["forwardLogScore"] = -5.0
        errors, _ = evaluator._validate_record(bad)
        self.assertTrue(any("invalidPath must have null" in err for err in errors))

        bad = make_record()
        bad["candidates"][0]["candidateId"] = bad["candidates"][1]["candidateId"]
        errors, _ = evaluator._validate_record(bad)
        self.assertTrue(any("duplicate" in err for err in errors))

        bad = make_record()
        bad["candidates"][0]["forwardLogScore"] = float("nan")
        errors, _ = evaluator._validate_record(bad)
        self.assertTrue(any("finite forward/viterbi" in err for err in errors))

    def test_family_results_must_match_bank_candidates(self) -> None:
        record = make_record()
        record["familyResults"][0]["validCandidates"] = 2
        record["familyResults"][0]["totalCandidates"] = 2
        errors, _ = evaluator._validate_record(record)
        self.assertTrue(any("validCandidates" in err for err in errors))
        self.assertTrue(any("totalCandidates" in err for err in errors))

        record = make_record()
        record["familyResults"][0]["bestCandidateId"] = "wrong_id"
        errors, _ = evaluator._validate_record(record)
        self.assertTrue(any("bestCandidateId" in err for err in errors))

        record = make_record()
        record["familyResults"][2] = family_entry(
            "SUBSTITUTION", score=None, best_id=None, best_word_index=None, valid=1, invalid=0
        )
        errors, _ = evaluator._validate_record(record)
        self.assertTrue(any("expected 0" in err for err in errors))

    def test_oracle_candidates_are_not_counted_as_bank_family_items(self) -> None:
        record = make_record()
        record["candidates"][2]["deltaForwardVsReference"] = 2.0
        errors, _ = evaluator._validate_record(record)
        self.assertEqual(errors, [])
        aggregate, _ = evaluator.evaluate_records([(1, "", record)], {}, [])
        summary = aggregate["summary"]
        self.assertEqual(summary["bankSearchCandidates"], 3)
        self.assertEqual(summary["oracleAlternativeCandidates"], 1)
        self.assertEqual(summary["validCandidates"], 3)
        self.assertEqual(summary["invalidCandidates"], 1)
        row = aggregate["records"][0]
        self.assertEqual(row["bankSearch"]["preferredFamily"], "OMISSION")
        self.assertEqual(row["bankSearch"]["bestScore"], 0.5)
        self.assertEqual(row["oracleAlternatives"]["candidateCount"], 1)
        self.assertEqual(row["oracleAlternatives"]["candidates"][0]["forwardLogScore"], -8.0)

    def test_duplicate_take_ids_are_rejected_without_duplicating_summaries(self) -> None:
        records = [
            (1, "", make_record(1)),
            (2, "", make_record(1)),
            (3, "", make_record(3)),
        ]
        aggregate, errors = evaluator.evaluate_records(records, {}, [])
        self.assertEqual(len(errors), 1)
        self.assertIn("duplicate takeId", errors[0]["errors"][0])
        self.assertEqual(aggregate["summary"]["totalRecords"], 3)
        self.assertEqual(aggregate["summary"]["validRecords"], 2)
        self.assertEqual(aggregate["summary"]["invalidRecords"], 1)
        self.assertEqual({row["takeId"] for row in aggregate["records"]}, {1, 3})

    def test_confirmed_labels_group_and_unconfirmed_warning(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            labels_path = Path(tmp) / "labels.jsonl"
            labels_path.write_text(
                "\n".join(
                    [
                        json.dumps(
                            {
                                "takeId": 1,
                                "label": "omission",
                                "humanConfirmed": True,
                                "expectedFamily": "omission",
                            }
                        ),
                        json.dumps({"takeId": 2, "label": "repetition", "humanConfirmed": False}),
                        json.dumps({"takeId": 999, "label": "missing", "humanConfirmed": True}),
                    ]
                )
                + "\n",
                encoding="utf-8",
            )
            confirmed, unconfirmed, label_errors = evaluator.load_labels(str(labels_path))
            self.assertEqual(label_errors, [])
            self.assertEqual(confirmed[1]["expectedFamily"], "OMISSION")
            self.assertEqual(len(unconfirmed), 1)

            aggregate, errors = evaluator.evaluate_records(
                [
                    (1, "", make_record(1)),
                    (2, "", make_record(2)),
                ],
                confirmed,
                unconfirmed,
            )
            self.assertEqual(errors, [])
            self.assertEqual(aggregate["summary"]["labeledRecords"], 1)
            self.assertEqual(aggregate["summary"]["unlabeledRecords"], 1)
            self.assertEqual(aggregate["summary"]["unconfirmedLabelRecords"], 1)
            self.assertEqual(aggregate["summary"]["labelsMissingTakeIds"], [999])
            self.assertIn("label_unconfirmed", aggregate["records"][1]["warnings"])
            group = aggregate["groups"]["omission"]
            self.assertEqual(group["takeCount"], 1)
            self.assertEqual(group["durationMs"]["mean"], 200.0)
            self.assertEqual(group["familyBestScores"]["OMISSION"]["mean"], 0.5)
            self.assertEqual(group["referenceValidForwardLogScore"]["mean"], -10.0)
            self.assertEqual(group["oracleValidCandidateForwardLogScore"]["mean"], -8.0)
            self.assertEqual(len(aggregate["falsePositiveObservations"]), 2)

    def test_invalid_expected_family_is_reported(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            labels_path = Path(tmp) / "labels.json"
            labels_path.write_text(
                json.dumps(
                    [
                        {
                            "takeId": 1,
                            "label": "omission",
                            "humanConfirmed": True,
                            "expectedFamily": "MADE_UP",
                        }
                    ]
                ),
                encoding="utf-8",
            )
            _, _, label_errors = evaluator.load_labels(str(labels_path))
            self.assertEqual(len(label_errors), 1)
            self.assertIn("expectedFamily", label_errors[0])

    def test_cli_preserves_input_and_writes_machine_readable_aggregate(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            input_path = root / "whole_take_results.jsonl"
            records = [make_record(1), invalid_reference_record(2)]
            raw = "".join(json.dumps(record) + "\n" for record in records)
            input_path.write_text(raw, encoding="utf-8")
            original_sha = hashlib.sha256(raw.encode("utf-8")).hexdigest()
            aggregate_path = root / "aggregate.json"
            table_path = root / "table.txt"
            result = subprocess.run(
                [
                    sys.executable,
                    str(SCRIPT),
                    "--input",
                    str(input_path),
                    "--output-json",
                    str(aggregate_path),
                    "--output-table",
                    str(table_path),
                ],
                check=False,
                capture_output=True,
                text=True,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(hashlib.sha256(input_path.read_bytes()).hexdigest(), original_sha)
            aggregate = json.loads(aggregate_path.read_text(encoding="utf-8"))
            self.assertEqual(aggregate["summary"]["totalRecords"], 2)
            self.assertEqual(aggregate["summary"]["validRecords"], 2)
            self.assertEqual(aggregate["summary"]["invalidRecords"], 0)
            self.assertTrue(aggregate["input"]["rawInputPreserved"])
            self.assertEqual(aggregate["input"]["sha256"], original_sha)
            table = table_path.read_text(encoding="utf-8")
            self.assertIn("Whole-take experiment evaluation", table)
            self.assertIn("OMISSION", table)
            self.assertIn("0.20", table)

    def test_cli_reports_invalid_lines_once_and_counts_them(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            input_path = root / "whole_take_results.jsonl"
            bad_record = make_record(2)
            bad_record["normalization"]["maxAbsRowSumError"] = 0.5
            lines = [
                json.dumps(make_record(1)),
                "{not valid json",
                json.dumps(bad_record),
            ]
            input_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
            aggregate_path = root / "aggregate.json"
            result = subprocess.run(
                [
                    sys.executable,
                    str(SCRIPT),
                    "--input",
                    str(input_path),
                    "--output-json",
                    str(aggregate_path),
                ],
                check=False,
                capture_output=True,
                text=True,
            )
            self.assertEqual(result.returncode, 1)
            aggregate = json.loads(aggregate_path.read_text(encoding="utf-8"))
            self.assertEqual(aggregate["summary"]["totalRecords"], 3)
            self.assertEqual(aggregate["summary"]["validRecords"], 1)
            self.assertEqual(aggregate["summary"]["invalidRecords"], 2)
            self.assertEqual(len(aggregate["errors"]), 2)
            self.assertEqual(len({e["line"] for e in aggregate["errors"]}), 2)

    def test_cli_refuses_to_overwrite_raw_input(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            input_path = Path(tmp) / "whole_take_results.jsonl"
            input_path.write_text(json.dumps(make_record(1)) + "\n", encoding="utf-8")
            before = input_path.read_bytes()
            result = subprocess.run(
                [
                    sys.executable,
                    str(SCRIPT),
                    "--input",
                    str(input_path),
                    "--output-json",
                    str(input_path),
                ],
                check=False,
                capture_output=True,
                text=True,
            )
            self.assertEqual(result.returncode, 2)
            self.assertIn("must not overwrite", result.stderr)
            self.assertEqual(input_path.read_bytes(), before)

    def test_modern_identity_allows_cross_session_take_ids_and_repeated_analyses(self) -> None:
        r1 = make_record(1)
        r1["sessionId"] = "sess-a"
        r1["takeKey"] = "sess-a:1"
        r1["recordId"] = "rec-1"

        # Same take analyzed again with a different config -> same takeKey, distinct recordId.
        r2 = make_record(1)
        r2["sessionId"] = "sess-a"
        r2["takeKey"] = "sess-a:1"
        r2["recordId"] = "rec-2"
        r2["experimentConfigId"] = "alt_cfg"

        # New process session resets takeId back to 1 -> distinct takeKey and recordId.
        r3 = make_record(1)
        r3["sessionId"] = "sess-b"
        r3["takeKey"] = "sess-b:1"
        r3["recordId"] = "rec-3"

        aggregate, errors = evaluator.evaluate_records([(1, "", r1), (2, "", r2), (3, "", r3)], {}, [])
        self.assertEqual(errors, [])
        self.assertEqual(aggregate["summary"]["validRecords"], 3)
        self.assertEqual(aggregate["summary"]["invalidRecords"], 0)
        self.assertEqual(aggregate["summary"]["unlabeledRecords"], 3)
        self.assertEqual(aggregate["summary"]["labeledRecords"], 0)
        self.assertEqual(aggregate["summary"]["ambiguousLegacyDuplicateCount"], 0)
        self.assertEqual({row["recordId"] for row in aggregate["records"]}, {"rec-1", "rec-2", "rec-3"})

        # A bare legacy takeId label must not falsely label modern records.
        agg_lbl, lbl_errors = evaluator.evaluate_records(
            [(1, "", r1), (2, "", r2), (3, "", r3)],
            {1: {"takeId": 1, "label": "legacy_lbl", "expectedFamily": None, "humanConfirmed": True}},
            [{"takeId": 1, "label": "legacy_unconf", "expectedFamily": None, "humanConfirmed": False}],
        )
        self.assertEqual(lbl_errors, [])
        self.assertEqual(agg_lbl["summary"]["labeledRecords"], 0)
        self.assertEqual(agg_lbl["summary"]["unlabeledRecords"], 3)
        self.assertEqual(agg_lbl["summary"]["unconfirmedLabelRecords"], 0)
        self.assertEqual(agg_lbl["summary"]["labelsMissingTakeIds"], [1])

        # True duplicate export (same recordId) must be rejected.
        dup = copy.deepcopy(r1)
        agg_dup, dup_errors = evaluator.evaluate_records([(1, "", r1), (2, "", dup)], {}, [])
        self.assertEqual(len(dup_errors), 1)
        self.assertIn("duplicate recordId", dup_errors[0]["errors"][0])
        self.assertEqual(agg_dup["summary"]["validRecords"], 1)
        self.assertEqual(agg_dup["summary"]["invalidRecords"], 1)

        # Mismatched takeKey must fail validation.
        bad_key = copy.deepcopy(r1)
        bad_key["takeKey"] = "wrong-session:1"
        bad_errors, _ = evaluator._validate_record(bad_key)
        self.assertTrue(any("takeKey" in err for err in bad_errors))

    def test_modern_record_id_label_matches_exact_record_only(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            labels_path = Path(tmp) / "labels.json"
            labels_path.write_text(
                json.dumps(
                    [
                        {
                            "recordId": "rec-1",
                            "label": "clean_112_1",
                            "expectedFamily": "NONE",
                            "humanConfirmed": True,
                            "notes": "Oppo A15s",
                        }
                    ]
                ),
                encoding="utf-8",
            )
            confirmed, unconfirmed, label_errors = evaluator.load_labels(str(labels_path))
            self.assertEqual(label_errors, [])
            self.assertEqual(unconfirmed, [])
            self.assertEqual(confirmed[("recordId", "rec-1")]["expectedFamily"], "REFERENCE")

            r1 = make_modern_record(1, "sess-a", "rec-1")
            r2 = make_modern_record(1, "sess-a", "rec-2")
            aggregate, errors = evaluator.evaluate_records(
                [(1, "", r1), (2, "", r2)], confirmed, unconfirmed
            )
            self.assertEqual(errors, [])
            summary = aggregate["summary"]
            self.assertEqual(summary["labeledRecords"], 1)
            self.assertEqual(summary["unlabeledRecords"], 1)
            self.assertEqual(summary["labelsMissingTakeIds"], [])
            self.assertEqual(summary["labelsMissingRecordIds"], [])
            self.assertEqual(summary["labelsMissingTakeKeys"], [])
            rows = {row["recordId"]: row for row in aggregate["records"]}
            self.assertEqual(rows["rec-1"]["humanLabel"], "clean_112_1")
            self.assertIsNone(rows["rec-2"]["humanLabel"])
            group = aggregate["groups"]["clean_112_1"]
            self.assertEqual(group["takeCount"], 1)
            self.assertEqual(group["takeIds"], [1])
            self.assertEqual(group["recordIds"], ["rec-1"])
            self.assertEqual(group["takeKeys"], ["sess-a:1"])
            observed = {
                row["recordId"]: row for row in aggregate["falsePositiveObservations"]
            }
            self.assertEqual(set(observed), {"rec-1", "rec-2"})
            self.assertEqual(observed["rec-1"]["takeKey"], "sess-a:1")
            self.assertEqual(observed["rec-2"]["recordId"], "rec-2")

    def test_take_key_label_applies_and_record_id_overrides(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            labels_path = Path(tmp) / "labels.jsonl"
            labels_path.write_text(
                "\n".join(
                    [
                        json.dumps(
                            {
                                "takeKey": "sess-a:1",
                                "label": "clean_take",
                                "expectedFamily": "NONE",
                                "humanConfirmed": True,
                            }
                        ),
                        json.dumps(
                            {
                                "recordId": "rec-2",
                                "label": "pause_take",
                                "expectedFamily": "NONE",
                                "humanConfirmed": True,
                            }
                        ),
                    ]
                )
                + "\n",
                encoding="utf-8",
            )
            confirmed, unconfirmed, label_errors = evaluator.load_labels(str(labels_path))
            self.assertEqual(label_errors, [])
            self.assertEqual(unconfirmed, [])

            r1 = make_modern_record(1, "sess-a", "rec-1")
            r2 = make_modern_record(1, "sess-a", "rec-2")
            r3 = make_modern_record(1, "sess-b", "rec-3")
            aggregate, errors = evaluator.evaluate_records(
                [(1, "", r1), (2, "", r2), (3, "", r3)], confirmed, unconfirmed
            )
            self.assertEqual(errors, [])
            summary = aggregate["summary"]
            self.assertEqual(summary["labeledRecords"], 2)
            self.assertEqual(summary["unlabeledRecords"], 1)
            self.assertEqual(summary["labelsMissingRecordIds"], [])
            self.assertEqual(summary["labelsMissingTakeKeys"], [])
            rows = {row["recordId"]: row for row in aggregate["records"]}
            self.assertEqual(rows["rec-1"]["humanLabel"], "clean_take")
            self.assertEqual(rows["rec-2"]["humanLabel"], "pause_take")
            self.assertIsNone(rows["rec-3"]["humanLabel"])
            self.assertEqual(
                set(aggregate["groups"]), {"clean_take", "pause_take"}
            )
            self.assertEqual(aggregate["groups"]["clean_take"]["recordIds"], ["rec-1"])
            self.assertEqual(aggregate["groups"]["clean_take"]["takeKeys"], ["sess-a:1"])
            self.assertEqual(aggregate["groups"]["pause_take"]["recordIds"], ["rec-2"])
            self.assertEqual(aggregate["groups"]["pause_take"]["takeKeys"], ["sess-a:1"])

    def test_bare_take_id_label_never_matches_modern_record(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            labels_path = Path(tmp) / "labels.json"
            labels_path.write_text(
                json.dumps(
                    [
                        {
                            "takeId": 1,
                            "label": "legacy_only",
                            "expectedFamily": "NONE",
                            "humanConfirmed": True,
                        }
                    ]
                ),
                encoding="utf-8",
            )
            confirmed, unconfirmed, label_errors = evaluator.load_labels(str(labels_path))
            self.assertEqual(label_errors, [])
            self.assertIn(1, confirmed)
            aggregate, errors = evaluator.evaluate_records(
                [(1, "", make_modern_record(1, "sess-a", "rec-1"))],
                confirmed,
                unconfirmed,
            )
            self.assertEqual(errors, [])
            summary = aggregate["summary"]
            self.assertEqual(summary["labeledRecords"], 0)
            self.assertEqual(summary["unlabeledRecords"], 1)
            self.assertEqual(summary["labelsMissingTakeIds"], [1])
            self.assertEqual(summary["labelsMissingRecordIds"], [])
            self.assertEqual(summary["labelsMissingTakeKeys"], [])
            self.assertIsNone(aggregate["records"][0]["humanLabel"])
            self.assertEqual(aggregate["groups"], {})

    def test_label_validation_rejects_duplicates_and_missing_identity(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            labels_path = Path(tmp) / "labels.json"
            labels_path.write_text(
                json.dumps(
                    [
                        {"recordId": "rec-1", "label": "first", "humanConfirmed": True},
                        {"recordId": "rec-1", "label": "second", "humanConfirmed": True},
                        {"takeKey": "sess-a:1", "label": "first", "humanConfirmed": True},
                        {"takeKey": "sess-a:1", "label": "second", "humanConfirmed": True},
                        {"takeId": 5, "label": "first", "humanConfirmed": True},
                        {"takeId": 5, "label": "second", "humanConfirmed": True},
                        {"label": "no_identity", "humanConfirmed": True},
                        {"recordId": "", "label": "empty_record", "humanConfirmed": True},
                        {"takeKey": 7, "label": "bad_take_key", "humanConfirmed": True},
                    ]
                ),
                encoding="utf-8",
            )
            _, _, label_errors = evaluator.load_labels(str(labels_path))
            self.assertEqual(len(label_errors), 6)
            joined = "\n".join(label_errors)
            self.assertIn("duplicate label for recordId", joined)
            self.assertIn("duplicate label for takeKey", joined)
            self.assertIn("duplicate label for takeId", joined)
            self.assertIn("must provide recordId, takeKey, or takeId", joined)
            self.assertIn("recordId: must be a non-empty string", joined)
            self.assertIn("takeKey: must be a non-empty string", joined)

    def test_unconfirmed_modern_labels_warn_without_counting_as_confirmed(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            labels_path = Path(tmp) / "labels.json"
            labels_path.write_text(
                json.dumps(
                    [
                        {
                            "recordId": "rec-1",
                            "label": "confirmed_take",
                            "expectedFamily": "NONE",
                            "humanConfirmed": True,
                        },
                        {
                            "recordId": "rec-2",
                            "label": "pending_record",
                            "humanConfirmed": False,
                        },
                        {
                            "takeKey": "sess-b:1",
                            "label": "pending_take_key",
                            "humanConfirmed": False,
                        },
                    ]
                ),
                encoding="utf-8",
            )
            confirmed, unconfirmed, label_errors = evaluator.load_labels(str(labels_path))
            self.assertEqual(label_errors, [])
            self.assertEqual(len(unconfirmed), 2)
            aggregate, errors = evaluator.evaluate_records(
                [
                    (1, "", make_modern_record(1, "sess-a", "rec-1")),
                    (2, "", make_modern_record(2, "sess-a", "rec-2")),
                    (3, "", make_modern_record(1, "sess-b", "rec-3")),
                ],
                confirmed,
                unconfirmed,
            )
            self.assertEqual(errors, [])
            summary = aggregate["summary"]
            self.assertEqual(summary["labeledRecords"], 1)
            self.assertEqual(summary["unlabeledRecords"], 2)
            self.assertEqual(summary["unconfirmedLabelRecords"], 2)
            rows = {row["recordId"]: row for row in aggregate["records"]}
            self.assertEqual(rows["rec-1"]["humanLabel"], "confirmed_take")
            self.assertNotIn("label_unconfirmed", rows["rec-1"]["warnings"])
            self.assertIsNone(rows["rec-2"]["humanLabel"])
            self.assertIn("label_unconfirmed", rows["rec-2"]["warnings"])
            self.assertIsNone(rows["rec-3"]["humanLabel"])
            self.assertIn("label_unconfirmed", rows["rec-3"]["warnings"])
            self.assertEqual(set(aggregate["groups"]), {"confirmed_take"})

    def test_unmatched_modern_labels_populate_missing_identity_lists(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            labels_path = Path(tmp) / "labels.json"
            labels_path.write_text(
                json.dumps(
                    [
                        {
                            "recordId": "rec-missing-b",
                            "label": "missing_b",
                            "humanConfirmed": True,
                        },
                        {
                            "recordId": "rec-missing-a",
                            "label": "missing_a",
                            "humanConfirmed": True,
                        },
                        {
                            "takeKey": "sess-missing:2",
                            "label": "missing_key_b",
                            "humanConfirmed": True,
                        },
                        {
                            "takeKey": "sess-missing:1",
                            "label": "missing_key_a",
                            "humanConfirmed": True,
                        },
                        {"takeId": 999, "label": "missing_legacy", "humanConfirmed": True},
                    ]
                ),
                encoding="utf-8",
            )
            confirmed, unconfirmed, label_errors = evaluator.load_labels(str(labels_path))
            self.assertEqual(label_errors, [])
            aggregate, errors = evaluator.evaluate_records(
                [(1, "", make_modern_record(1, "sess-a", "rec-1"))],
                confirmed,
                unconfirmed,
            )
            self.assertEqual(errors, [])
            summary = aggregate["summary"]
            self.assertEqual(summary["labeledRecords"], 0)
            self.assertEqual(summary["unlabeledRecords"], 1)
            self.assertEqual(
                summary["labelsMissingRecordIds"], ["rec-missing-a", "rec-missing-b"]
            )
            self.assertEqual(
                summary["labelsMissingTakeKeys"],
                ["sess-missing:1", "sess-missing:2"],
            )
            self.assertEqual(summary["labelsMissingTakeIds"], [999])
            self.assertEqual(aggregate["groups"], {})

    def test_ambiguous_legacy_duplicates_are_excluded_from_aggregates(self) -> None:
        l1 = make_record(1)
        l2 = make_record(1)
        l3 = make_record(3)
        confirmed = {
            1: {"takeId": 1, "label": "omission", "expectedFamily": "OMISSION", "humanConfirmed": True},
            3: {"takeId": 3, "label": "clean", "expectedFamily": "REFERENCE", "humanConfirmed": True},
        }
        aggregate, errors = evaluator.evaluate_records([(1, "", l1), (2, "", l2), (3, "", l3)], confirmed, [])
        self.assertEqual(len(errors), 1)
        self.assertEqual(aggregate["summary"]["ambiguousLegacyTakeIds"], [1])
        self.assertEqual(aggregate["summary"]["ambiguousLegacyDuplicateCount"], 1)
        self.assertEqual(list(aggregate["groups"].keys()), ["clean"])
        # Only unambiguous record takeId=3 contributes to falsePositiveObservations.
        self.assertEqual({obs["takeId"] for obs in aggregate["falsePositiveObservations"]}, {3})
        # Historical records never get invented sessionId / takeKey / recordId.
        for row in aggregate["records"]:
            self.assertIsNone(row["sessionId"])
            self.assertIsNone(row["takeKey"])
            self.assertIsNone(row["recordId"])
            self.assertIn("legacy_missing_identity", row["warnings"])

    def test_decoder_hypothesis_validation(self) -> None:
        rec = make_record(1)
        rec["sessionId"] = "sess-d"
        rec["takeKey"] = "sess-d:1"
        rec["recordId"] = "rec-d1"
        rec["decoderHypothesis"] = {
            "version": "decoder-hyp-v1",
            "recordId": "rec-d1",
            "surah": 1,
            "ayah": 1,
            "exactMatch": False,
            "ambiguousAlignment": True,
            "tiedStepCount": 1,
            "editDistance": 1,
            "referenceUnitCount": 4,
            "decodedUnitCount": 4,
            "substitutions": 1,
            "omissions": 0,
            "insertions": 0,
            "filteredNonAcousticCount": 0,
            "leadingInsertions": 0,
            "changedWords": [
                {
                    "sdkWordIndex": 1,
                    "referenceUnits": [27, 33],
                    "decodedUnits": [3, 33],
                    "substitutions": 1,
                    "omissions": 0,
                    "insertions": 0,
                    "firstMs": 200,
                    "lastMs": 400,
                    "minConfidence": 0.85,
                }
            ],
            "edits": [
                {
                    "op": "SUBSTITUTE",
                    "sdkWordIndex": 1,
                    "referenceTokenId": 27,
                    "decodedTokenId": 3,
                    "decodedFirstMs": 200,
                    "decodedLastMs": 320,
                    "decodedConfidence": 0.85,
                }
            ],
        }
        errors, warnings = evaluator._validate_record(rec)
        self.assertEqual(errors, [])
        self.assertEqual(warnings, [])

        bad_id = copy.deepcopy(rec)
        bad_id["decoderHypothesis"]["recordId"] = "other"
        self.assertTrue(any("recordId" in e for e in evaluator._validate_record(bad_id)[0]))

        bad_sum = copy.deepcopy(rec)
        bad_sum["decoderHypothesis"]["editDistance"] = 2
        self.assertTrue(any("editDistance" in e for e in evaluator._validate_record(bad_sum)[0]))

        bad_op = copy.deepcopy(rec)
        bad_op["decoderHypothesis"]["edits"][0]["op"] = "MATCH"
        self.assertTrue(any("edits[0].op" in e for e in evaluator._validate_record(bad_op)[0]))


if __name__ == "__main__":
    unittest.main()
