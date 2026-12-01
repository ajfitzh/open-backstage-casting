export type UnknownRecord =
  Record<string, unknown>;

export function requireRecord(
  value: unknown,
  path: string,
  errors: string[]
): UnknownRecord | null {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    errors.push(`${path} must be an object.`);
    return null;
  }

  return value as UnknownRecord;
}

export function requireText(
  value: unknown,
  path: string,
  errors: string[]
): string {
  if (
    typeof value !== "string" ||
    !value.trim()
  ) {
    errors.push(
      `${path} must be a nonblank string.`
    );
    return "";
  }

  return value.trim();
}

export function optionalText(
  value: unknown,
  path: string,
  errors: string[]
): string | undefined {
  if (
    value === undefined ||
    value === null
  ) {
    return undefined;
  }

  if (typeof value !== "string") {
    errors.push(`${path} must be a string.`);
    return undefined;
  }

  return value;
}

/**
 * Validates authored prose while preserving its original whitespace.
 *
 * IDs, labels, and titles use requireText(), which normalizes surrounding
 * whitespace. Script dialogue, lyrics, directions, and cues must not be
 * silently rewritten during validation.
 */
export function requireContentText(
  value: unknown,
  path: string,
  errors: string[]
): string {
  if (
    typeof value !== "string" ||
    !value.trim()
  ) {
    errors.push(
      `${path} must be a nonblank string.`
    );
    return "";
  }

  return value;
}

export function requireNumber(
  value: unknown,
  path: string,
  errors: string[]
): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value)
  ) {
    errors.push(`${path} must be a number.`);
    return 0;
  }

  return value;
}

export function optionalNumber(
  value: unknown,
  path: string,
  errors: string[]
): number | undefined {
  if (
    value === undefined ||
    value === null
  ) {
    return undefined;
  }

  if (
    typeof value !== "number" ||
    !Number.isFinite(value)
  ) {
    errors.push(`${path} must be a number.`);
    return undefined;
  }

  return value;
}

export function optionalStringArray(
  value: unknown,
  path: string,
  errors: string[]
): string[] | undefined {
  if (
    value === undefined ||
    value === null
  ) {
    return undefined;
  }

  if (!Array.isArray(value)) {
    errors.push(
      `${path} must be an array of strings.`
    );
    return undefined;
  }

  const result: string[] = [];

  value.forEach((item, index) => {
    if (
      typeof item !== "string" ||
      !item.trim()
    ) {
      errors.push(
        `${path}[${index}] must be a nonblank string.`
      );
      return;
    }

    result.push(item.trim());
  });

  return result;
}
