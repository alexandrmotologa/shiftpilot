import {
  CallOutIntent,
  Operator,
  ParsedCallOut,
  ShiftSlot,
  ShiftType,
} from "../storage/types";

function stripDiacritics(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ș|ş/gi, "s")
    .replace(/ț|ţ/gi, "t")
    .replace(/ă/gi, "a")
    .replace(/â/gi, "a")
    .replace(/î/gi, "i");
}

function detectLanguage(text: string): "ro" | "en" | "mixed" {
  const norm = stripDiacritics(text.toLowerCase());
  const roTokens = [
    "nu pot",
    "nu poate",
    "maine",
    "azi",
    "astazi",
    "poimaine",
    "tura",
    "schimb",
    "dimineata",
    "seara",
    "noapte",
    "noaptea",
    "febra",
    "bolnav",
    "urgenta",
    "luni",
    "marti",
    "miercuri",
    "joi",
    "vineri",
    "sambata",
    "duminica",
    "ajunge",
    "veni",
  ];
  const enTokens = [
    "cannot",
    "can't",
    "won't",
    "tomorrow",
    "today",
    "shift",
    "swap",
    "morning",
    "evening",
    "night",
    "sick",
    "fever",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
  ];
  const hasRo = roTokens.some((token) => norm.includes(token));
  const hasEn = enTokens.some((token) => norm.includes(token));
  if (hasRo && hasEn) return "mixed";
  if (hasRo) return "ro";
  return "en";
}

function detectIntent(norm: string): CallOutIntent {
  if (/\b(swap|schimb|schimba|trade|switch|replace me|inlocu)\b/.test(norm)) {
    return "swap";
  }
  return "callout";
}

function detectShiftType(norm: string): ShiftType | null {
  const hourRangeMatch = norm.match(/\b(\d{1,2})(?::\d{2})?\s*[-–]\s*(\d{1,2})(?::\d{2})?\b/);
  if (hourRangeMatch) {
    const startHour = Number(hourRangeMatch[1]);
    if (startHour >= 6 && startHour <= 11) return "morning";
    if (startHour >= 14 && startHour <= 19) return "evening";
    if (startHour === 0 || startHour >= 21 || startHour <= 4) return "night";
  }

  if (/\b(dimineata|morning|08:00|8am)\b/.test(norm)) return "morning";
  if (/\b(seara|dupa-amiaza|dupa amiaza|evening|afternoon|16:00|4pm)\b/.test(norm)) {
    return "evening";
  }
  if (/\b(noapte|noaptea|night|overnight|00:00|midnight)\b/.test(norm)) return "night";
  return null;
}

function detectDayOffset(
  norm: string,
  weekStartIso: string,
  referenceDate: Date
): number | null {
  const weekStartMs = Date.parse(weekStartIso);
  const refUtcMidnight = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate()
  );
  const currentOffset = Math.round((refUtcMidnight - weekStartMs) / (24 * 3600 * 1000));

  if (/\b(poimaine|day after tomorrow)\b/.test(norm)) {
    return Math.max(0, Math.min(6, currentOffset + 2));
  }
  if (/\b(maine|miine|tomorrow)\b/.test(norm)) {
    const next = currentOffset + 1;
    return next >= 0 && next <= 6 ? next : 1;
  }
  if (/\b(azi|astazi|today|tonight|diseara)\b/.test(norm)) {
    return currentOffset >= 0 && currentOffset <= 6 ? currentOffset : 0;
  }

  const weekdayMap: Array<[RegExp, number]> = [
    [/\b(luni|monday|mon)\b/, 0],
    [/\b(marti|tuesday|tue)\b/, 1],
    [/\b(miercuri|wednesday|wed)\b/, 2],
    [/\b(joi|thursday|thu)\b/, 3],
    [/\b(vineri|friday|fri)\b/, 4],
    [/\b(sambata|saturday|sat)\b/, 5],
    [/\b(duminica|sunday|sun)\b/, 6],
  ];

  for (const [pattern, offset] of weekdayMap) {
    if (pattern.test(norm)) return offset;
  }

  return null;
}

function detectOperator(norm: string, operators: Operator[]): Operator | null {
  for (const op of operators) {
    const fullNorm = stripDiacritics(op.fullName.toLowerCase());
    if (norm.includes(fullNorm)) return op;
  }
  for (const op of operators) {
    const tokens = stripDiacritics(op.fullName.toLowerCase())
      .split(/\s+/)
      .filter((part) => part.length >= 3);
    if (tokens.some((token) => new RegExp(`\\b${token}\\b`).test(norm))) {
      return op;
    }
  }
  return null;
}

function extractReason(rawText: string, norm: string, intent: CallOutIntent): string {
  if (/\b(febra|fever)\b/.test(norm)) return "Sudden fever / illness";
  if (/\b(sick|bolnav|bolnava|ill|flu|gripa|racit|medical|doctor)\b/.test(norm)) {
    return "Medical call-out";
  }
  if (/\b(family|familie|copil|child|emergency|urgenta)\b/.test(norm)) {
    return "Family or urgent personal commitment";
  }
  if (/\b(transit|traffic|train|flight|transport|intarziere|delay)\b/.test(norm)) {
    return "Transit or travel disruption";
  }

  const commaIndex = rawText.indexOf(",");
  if (commaIndex !== -1) {
    const tail = rawText.slice(commaIndex + 1).trim();
    if (tail.length >= 4 && tail.length <= 160) {
      return tail;
    }
  }

  return intent === "swap"
    ? "Operator requested a shift swap"
    : "Operator reported unavailability";
}

export function parseCallOutDeterministic(params: {
  text: string;
  operators: Operator[];
  shifts: ShiftSlot[];
  weekStartIso: string;
  referenceDate?: Date;
}): ParsedCallOut {
  const rawText = params.text.trim().slice(0, 1000);
  const norm = stripDiacritics(rawText.toLowerCase());
  const detectedLanguage = detectLanguage(rawText);
  const intent = detectIntent(norm);
  const matchedOperator = detectOperator(norm, params.operators);
  const shiftTypeGuess = detectShiftType(norm);
  const dayOffset = detectDayOffset(
    norm,
    params.weekStartIso,
    params.referenceDate ?? new Date()
  );

  const weekStartMs = Date.parse(params.weekStartIso);
  const operatorHasShiftOnDayOffset =
    matchedOperator !== null &&
    dayOffset !== null &&
    params.shifts.some((shift) => {
      const sOffset = Math.round(
        (Date.parse(shift.startIso) - weekStartMs) / (24 * 3600 * 1000)
      );
      return (
        sOffset === dayOffset &&
        (shift.assignedOperatorId === matchedOperator.id ||
          shift.previousOperatorId === matchedOperator.id)
      );
    });

  let bestShift: ShiftSlot | null = null;
  let bestScore = -1;

  for (const shift of params.shifts) {
    let score = 0;
    const shiftDayOffset = Math.round(
      (Date.parse(shift.startIso) - weekStartMs) / (24 * 3600 * 1000)
    );

    if (matchedOperator) {
      if (
        shift.assignedOperatorId === matchedOperator.id ||
        shift.previousOperatorId === matchedOperator.id
      ) {
        score += 7;
      } else if (shift.team === matchedOperator.team) {
        score += 1;
      }
    }

    if (dayOffset !== null && shiftDayOffset === dayOffset) {
      score += operatorHasShiftOnDayOffset || !matchedOperator ? 4 : 2;
    }

    if (shiftTypeGuess !== null && shift.shiftType === shiftTypeGuess) {
      score += 4;
    }

    if (shift.status === "uncovered" || shift.status === "swap_requested") {
      score += 1;
    }

    if (score > bestScore) {
      bestScore = score;
      bestShift = shift;
    }
  }

  const confidence = Math.min(
    0.97,
    Math.max(0.35, 0.35 + (matchedOperator ? 0.25 : 0) + (shiftTypeGuess ? 0.2 : 0) + (dayOffset !== null ? 0.17 : 0))
  );

  return {
    operatorId: matchedOperator?.id ?? null,
    operatorNameGuess: matchedOperator?.fullName ?? null,
    shiftId: bestScore >= 4 && bestShift ? bestShift.id : bestShift?.id ?? null,
    dayOffsetFromWeekStart: dayOffset,
    shiftTypeGuess,
    intent,
    reason: extractReason(rawText, norm, intent),
    confidence: Math.round(confidence * 100) / 100,
    detectedLanguage,
    source: "deterministic",
    fallbackReason: null,
  };
}
