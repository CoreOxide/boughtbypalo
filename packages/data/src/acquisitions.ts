import { RAW_ACQUISITIONS } from "./generated-acquisitions.js";
import { AcquisitionsListSchema, type Acquisition } from "./schema.js";

export const ACQUISITIONS: readonly Acquisition[] = AcquisitionsListSchema.parse(RAW_ACQUISITIONS);
