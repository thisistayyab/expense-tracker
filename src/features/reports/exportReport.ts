import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import type { MonthlyReport } from "../../lib/domain/monthly-report";
import { buildStatementHtml, statementFileName } from "./statementHtml";

/**
 * The statement as a file the user owns: rendered locally, written to the cache
 * directory under a readable name, then handed to the system share sheet (save to
 * Files, print, mail, AirDrop). Nothing is uploaded and no account is involved.
 *
 * `printToFileAsync` also returns its own temp file, inside the print module's cache
 * directory. Reading or moving that URI is not allowed on every install — where the
 * file system is scoped (Expo Go keeps it inside the experience directory) the move
 * is rejected with "Missing 'read' permission for accessing the file". So the PDF is
 * requested as base64 and written to a file this app created itself, the same route
 * the CSV and backup exports take.
 */

export type ReportPdfResult = {
  fileName: string;
  uri: string;
  /** False when the platform has no share sheet; the file still exists at `uri`. */
  shared: boolean;
};

export function canExportReportPdf(): boolean {
  return Platform.OS !== "web";
}

export async function saveReportPdf(report: MonthlyReport): Promise<ReportPdfResult> {
  if (!canExportReportPdf()) {
    throw new Error("PDF statements are made in the mobile app. Nothing leaves this device.");
  }

  const { base64, uri: tempUri } = await Print.printToFileAsync({
    html: buildStatementHtml(report),
    // A4 at 72 PPI, the same size the document declares in `@page`.
    width: 595,
    height: 842,
    base64: true,
  });
  if (!base64) {
    try {
      if (tempUri) {
        const temp = new File(tempUri);
        if (temp.exists) temp.delete();
      }
    } catch {}
    throw new Error("The PDF came back empty.");
  }

  const fileName = statementFileName(report);
  const target = new File(Paths.cache, fileName);
  if (target.exists) target.delete();
  await target.write(base64, { encoding: "base64" });
  try {
    if (tempUri) {
      const temp = new File(tempUri);
      if (temp.exists) temp.delete();
    }
  } catch {}

  if (!(await Sharing.isAvailableAsync())) {
    return { fileName, uri: target.uri, shared: false };
  }

  await Sharing.shareAsync(target.uri, {
    mimeType: "application/pdf",
    dialogTitle: `Save ${report.label} statement`,
    UTI: "com.adobe.pdf",
  });
  return { fileName, uri: target.uri, shared: true };
}
