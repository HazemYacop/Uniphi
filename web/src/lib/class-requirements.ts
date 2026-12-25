export type RequirementFieldType = "text" | "number" | "email";

export type RequirementField = {
  label: string;
  type: RequirementFieldType;
};

export const requirementFieldTypes: RequirementFieldType[] = [
  "text",
  "number",
  "email",
];

export type ClassRequirements = {
  fields: string[];
  fieldDefs: RequirementField[];
  emailDomains: string[];
  studentIdMin: number | null;
  studentIdMax: number | null;
};

export type ClassRequirementsRow = {
  required_fields?: unknown;
  allowed_email_domains?: unknown;
  student_id_min?: unknown;
  student_id_max?: unknown;
};

const MAX_FIELDS = 8;
const MAX_FIELD_LENGTH = 60;
const MAX_DOMAINS = 10;

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

export function parseFieldLabels(value: unknown): string[] {
  return parseRequirementFields(value).map((field) => field.label);
}

/** Reads the stored fields. Older classes store plain labels. */
export function parseRequirementFields(value: unknown): RequirementField[] {
  if (!Array.isArray(value)) return [];
  const fields: RequirementField[] = [];
  for (const item of value) {
    if (typeof item === "string") {
      const label = item.trim();
      if (label) fields.push({ label, type: "text" });
      continue;
    }
    if (item && typeof item === "object") {
      const record = item as { label?: unknown; type?: unknown };
      const label = typeof record.label === "string" ? record.label.trim() : "";
      if (!label) continue;
      const type = requirementFieldTypes.includes(
        record.type as RequirementFieldType
      )
        ? (record.type as RequirementFieldType)
        : "text";
      fields.push({ label, type });
    }
  }
  return fields.slice(0, MAX_FIELDS);
}

export function normalizeClassRequirements(
  row: ClassRequirementsRow | undefined
): ClassRequirements {
  if (!row) {
    return {
      fields: [],
      fieldDefs: [],
      emailDomains: [],
      studentIdMin: null,
      studentIdMax: null,
    };
  }

  const min = row.student_id_min;
  const max = row.student_id_max;
  const fieldDefs = parseRequirementFields(row.required_fields);

  return {
    fields: fieldDefs.map((field) => field.label),
    fieldDefs,
    emailDomains: toStringArray(row.allowed_email_domains)
      .map((domain) => domain.trim().toLowerCase().replace(/^@/, ""))
      .filter(Boolean)
      .slice(0, MAX_DOMAINS),
    studentIdMin: min === null || min === undefined ? null : Number(min),
    studentIdMax: max === null || max === undefined ? null : Number(max),
  };
}

export function hasRequirements(requirements: ClassRequirements): boolean {
  return (
    requirements.fields.length > 0 ||
    requirements.emailDomains.length > 0 ||
    requirements.studentIdMin !== null ||
    requirements.studentIdMax !== null
  );
}

/** Parses the textarea/comma input from the class settings form. */
export function parseRequirementsForm(formData: FormData):
  | { error: null; requirements: ClassRequirements }
  | { error: string; requirements: null } {
  const rawJson = String(formData.get("fieldsJson") ?? "");
  let fieldDefs: RequirementField[] = [];

  if (rawJson) {
    try {
      fieldDefs = parseRequirementFields(JSON.parse(rawJson));
    } catch {
      return {
        error: "The join requirement fields could not be read.",
        requirements: null,
      };
    }
  } else {
    const rawFields = String(formData.get("requiredFields") ?? "");
    fieldDefs = rawFields
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((label) => ({ label, type: "text" as const }));
  }

  if (!fieldDefs.length && rawJson.trim() === "[]") {
    fieldDefs = [];
  }
  const fields = fieldDefs.map((field) => field.label);

  if (fields.length > MAX_FIELDS) {
    return { error: `Add at most ${MAX_FIELDS} required details.`, requirements: null };
  }
  if (fields.some((field) => field.length > MAX_FIELD_LENGTH)) {
    return {
      error: `Each required detail must be ${MAX_FIELD_LENGTH} characters or fewer.`,
      requirements: null,
    };
  }
  if (new Set(fields.map((field) => field.toLowerCase())).size !== fields.length) {
    return { error: "Each required detail must be different.", requirements: null };
  }
  if (fields.some((field) => !field)) {
    return { error: "Each join requirement needs a label.", requirements: null };
  }

  const rawDomains = String(formData.get("emailDomains") ?? "");
  const emailDomains = rawDomains
    .split(/[,\s]+/)
    .map((domain) => domain.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);

  if (emailDomains.length > MAX_DOMAINS) {
    return { error: `Add at most ${MAX_DOMAINS} email domains.`, requirements: null };
  }
  const domainPattern = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
  if (emailDomains.some((domain) => !domainPattern.test(domain))) {
    return {
      error: "Enter valid email domains, for example fci-cu.edu.eg.",
      requirements: null,
    };
  }

  const minRaw = String(formData.get("studentIdMin") ?? "").trim();
  const maxRaw = String(formData.get("studentIdMax") ?? "").trim();
  const parseBound = (raw: string) => (/^\d{1,12}$/.test(raw) ? Number(raw) : null);

  if (minRaw && parseBound(minRaw) === null) {
    return { error: "The minimum student ID must be a number.", requirements: null };
  }
  if (maxRaw && parseBound(maxRaw) === null) {
    return { error: "The maximum student ID must be a number.", requirements: null };
  }

  const studentIdMin = minRaw ? parseBound(minRaw) : null;
  const studentIdMax = maxRaw ? parseBound(maxRaw) : null;
  if (
    studentIdMin !== null &&
    studentIdMax !== null &&
    studentIdMin > studentIdMax
  ) {
    return {
      error: "The minimum student ID must be lower than the maximum.",
      requirements: null,
    };
  }

  return {
    error: null,
    requirements: {
      fields,
      fieldDefs,
      emailDomains,
      studentIdMin,
      studentIdMax,
    },
  };
}

/** Email domain and student ID checks. Students only learn that the ID is wrong. */
export function validateJoinEligibility({
  requirements,
  email,
  studentId,
}: {
  requirements: ClassRequirements;
  email: string | null;
  studentId: string | null;
}): string | null {
  if (requirements.emailDomains.length) {
    const domain = email?.split("@")[1]?.toLowerCase() ?? "";
    if (!domain || !requirements.emailDomains.includes(domain)) {
      return `This class only accepts emails ending in ${requirements.emailDomains
        .map((item) => `@${item}`)
        .join(", ")}.`;
    }
  }

  if (requirements.studentIdMin !== null || requirements.studentIdMax !== null) {
    const numericId = studentId?.trim() ?? "";
    if (!/^\d+$/.test(numericId)) {
      return "Your student ID is not accepted for this class.";
    }
    const value = Number(numericId);
    if (
      (requirements.studentIdMin !== null && value < requirements.studentIdMin) ||
      (requirements.studentIdMax !== null && value > requirements.studentIdMax)
    ) {
      return "Your student ID is not accepted for this class.";
    }
  }

  return null;
}

export function validateJoinInfo({
  requirements,
  email,
  studentId,
  values,
}: {
  requirements: ClassRequirements;
  email: string | null;
  studentId: string | null;
  values: Record<string, string>;
}): string | null {
  const eligibilityError = validateJoinEligibility({
    requirements,
    email,
    studentId,
  });
  if (eligibilityError) return eligibilityError;

  for (const field of requirements.fields) {
    const value = (values[field] ?? "").trim();
    if (!value) {
      return `Enter your ${field} to join this class.`;
    }
    if (value.length > 200) {
      return `${field} must be 200 characters or fewer.`;
    }
    const type = requirements.fieldDefs?.find((item) => item.label === field)?.type;
    if (type === "number" && !/^\d+$/.test(value)) {
      return `${field} must be a number.`;
    }
    if (type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      return `${field} must be a valid email address.`;
    }
  }

  return null;
}
