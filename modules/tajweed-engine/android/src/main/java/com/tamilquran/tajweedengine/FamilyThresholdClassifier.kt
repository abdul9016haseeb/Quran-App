package com.tamilquran.tajweedengine

/**
 * Classifies independent family scores against their own thresholds. Scores from different families are never
 * compared with each other.
 */
object FamilyThresholdClassifier {
  fun classify(families: List<FamilyThreshold>): FamilyThresholdOutcome {
    if (families.isEmpty()) {
      return FamilyThresholdOutcome.Failure(
        FamilyThresholdErrorCode.EMPTY_FAMILY_SET,
        "At least one family score is required.",
      )
    }
    val seen = HashSet<String>(families.size)
    for (family in families) {
      if (family.id.isEmpty()) {
        return FamilyThresholdOutcome.Failure(
          FamilyThresholdErrorCode.INVALID_FAMILY_ID,
          "Family id must not be empty.",
        )
      }
      if (!seen.add(family.id)) {
        return FamilyThresholdOutcome.Failure(
          FamilyThresholdErrorCode.DUPLICATE_FAMILY_ID,
          "Family ids must be unique.",
        )
      }
      if (!family.score.isFinite() || !family.threshold.isFinite()) {
        return FamilyThresholdOutcome.Failure(
          FamilyThresholdErrorCode.NON_FINITE_VALUE,
          "Family scores and thresholds must be finite.",
        )
      }
    }

    val exceeded = ArrayList<String>(2)
    for (family in families) {
      if (family.score > family.threshold) exceeded.add(family.id)
    }
    return when (exceeded.size) {
      0 -> FamilyThresholdOutcome.Undetected
      1 -> FamilyThresholdOutcome.Classified(exceeded[0])
      else -> FamilyThresholdOutcome.Ambiguous(exceeded.toList())
    }
  }
}

data class FamilyThreshold(
  val id: String,
  val score: Double,
  val threshold: Double,
)

enum class FamilyThresholdErrorCode {
  EMPTY_FAMILY_SET,
  INVALID_FAMILY_ID,
  DUPLICATE_FAMILY_ID,
  NON_FINITE_VALUE,
}

sealed class FamilyThresholdOutcome {
  data object Undetected : FamilyThresholdOutcome()
  data class Classified(val familyId: String) : FamilyThresholdOutcome()
  data class Ambiguous(val familyIds: List<String>) : FamilyThresholdOutcome()
  data class Failure(val code: FamilyThresholdErrorCode, val message: String) : FamilyThresholdOutcome()
}
