// Import (IM-1): the files the app offers for filling in by hand or with an AI
// assistant, built from the reference data. Pure: no Firebase, network or UI.

import { NotImplementedError } from "../errors";
import type { ClassName, ReferenceData } from "./types";

/** A skill as the skill list offered for importing names it (IM-1). */
export interface ImportSkillName {
  name: string;
  /** Tree names, in the skill list's order. */
  trees: string[];
  /** The classes those trees are open to. */
  classes: ClassName[];
  /** How many times a character can take it. */
  maxTimes: number;
}

/** The template: a file in the export format with one made-up example character, as JSON text. */
export function importTemplate(_ref: ReferenceData): string {
  throw NotImplementedError.stub("The import template", "M5");
}

/** A JSON Schema describing the format a file to import can use. */
export function importSchema(_ref: ReferenceData): Record<string, unknown> {
  throw NotImplementedError.stub("The import schema", "M5");
}

/** The skills a file can name, retired ones left out, by name. */
export function importSkillNames(_ref: ReferenceData): ImportSkillName[] {
  throw NotImplementedError.stub("The import skill list", "M5");
}
