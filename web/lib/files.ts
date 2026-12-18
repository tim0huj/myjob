import mammoth from "mammoth";
import type { InputDocument } from "./analyze";
import type { DocumentKind } from "./scoring";

export type UploadedFile = { kind: DocumentKind; name: string; data: string }; // data: base64

// The kinds of material the site takes. "interview" is the person's own account of
// their work, spoken or typed, sent as a text file.
export const KINDS = ["resume", "job_description", "kpi", "output", "work_log", "interview"] as const satisfies readonly DocumentKind[];

export class UnsupportedFile extends Error {}

const extension = (name: string) => name.toLowerCase().split(".").pop() ?? "";
export const ACCEPTED = ["pdf", "docx", "txt", "md"];

// Turns an uploaded file into something the analysis can read:
// PDFs go to Claude as they are, Word and text files are read here.
export async function toDocument(file: UploadedFile): Promise<InputDocument> {
  const bytes = Buffer.from(file.data, "base64");
  switch (extension(file.name)) {
    case "pdf":
      if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw new UnsupportedFile(file.name);
      return { kind: file.kind, pdf: file.data };
    case "docx": {
      const { value } = await mammoth.extractRawText({ buffer: bytes }).catch(() => {
        throw new UnsupportedFile(file.name);
      });
      return { kind: file.kind, text: value };
    }
    case "txt":
    case "md":
      return { kind: file.kind, text: bytes.toString("utf8") };
    default:
      throw new UnsupportedFile(file.name);
  }
}
