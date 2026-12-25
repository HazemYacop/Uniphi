const CAIRO_TIME_ZONE = "Africa/Cairo";

type CairoDateParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

const cairoFormatter = new Intl.DateTimeFormat("en", {
  timeZone: CAIRO_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function getCairoParts(date: Date): CairoDateParts {
  const values: Record<string, string> = {};
  for (const part of cairoFormatter.formatToParts(date)) {
    values[part.type] = part.value;
  }

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
  };
}

function sameParts(left: CairoDateParts, right: CairoDateParts) {
  return (
    left.year === right.year &&
    left.month === right.month &&
    left.day === right.day &&
    left.hour === right.hour &&
    left.minute === right.minute
  );
}

export function cairoInputToUtc(value: string): string | null {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }

  const requested: CairoDateParts = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
  };
  const requestedAsUtc = Date.UTC(
    requested.year,
    requested.month - 1,
    requested.day,
    requested.hour,
    requested.minute
  );
  const calendarCheck = new Date(requestedAsUtc);
  if (
    calendarCheck.getUTCFullYear() !== requested.year ||
    calendarCheck.getUTCMonth() + 1 !== requested.month ||
    calendarCheck.getUTCDate() !== requested.day ||
    requested.hour > 23 ||
    requested.minute > 59
  ) {
    return null;
  }

  let candidate = requestedAsUtc;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const actual = getCairoParts(new Date(candidate));
    if (sameParts(actual, requested)) {
      return new Date(candidate).toISOString();
    }

    const actualAsUtc = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute
    );
    candidate += requestedAsUtc - actualAsUtc;
  }

  return null;
}

export function utcToCairoInput(value: string | Date): string {
  const parts = getCairoParts(new Date(value));
  const twoDigits = (part: number) => String(part).padStart(2, "0");

  return `${parts.year}-${twoDigits(parts.month)}-${twoDigits(parts.day)}T${twoDigits(parts.hour)}:${twoDigits(parts.minute)}`;
}

export function getDefaultQuizStart(now: number): string {
  return utcToCairoInput(new Date(now + 60 * 60 * 1000));
}

export function isQuizFinished(
  startAt: string,
  joinWindowMinutes: number,
  durationMinutes: number,
  now: number
): boolean {
  const endTime =
    new Date(startAt).getTime() +
    (joinWindowMinutes + durationMinutes) * 60_000;
  return endTime <= now;
}

export function isQuizInProgress(
  startAt: string,
  joinWindowMinutes: number,
  durationMinutes: number,
  now: number
): boolean {
  const startTime = new Date(startAt).getTime();
  const endTime =
    startTime + (joinWindowMinutes + durationMinutes) * 60_000;
  return (
    Number.isFinite(startTime) &&
    startTime <= now &&
    endTime > now
  );
}
