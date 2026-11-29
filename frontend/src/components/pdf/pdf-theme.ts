/**
 * Shared look for generated PDFs (reports, prescriptions).
 *
 * Why headings need their own line height: the PDF engine turns the page's `lineHeight: 1.4`
 * into a fixed 14pt (1.4 × the 10pt body text) and every child inherits that, so 16–22pt
 * headings got a line box shorter than the text itself and the next line overlapped them.
 */

/** ClinicBase brand teal (matches the app's primary colour). */
export const PDF_BRAND = "#0f766e";
export const PDF_INK = "#0f172a";
export const PDF_MUTED = "#64748b";

/** A bold heading with a line height scaled to its own size. */
export function pdfHeading(fontSize: number, color: string = PDF_INK) {
  return { fontSize, lineHeight: 1.2, fontWeight: "bold" as const, color };
}

/** The small grey line under a heading, with room between the two. */
export const pdfSubheading = { fontSize: 9, lineHeight: 1.4, color: PDF_MUTED, marginTop: 4 };
