#!/usr/bin/env node
/**
 * Compte, pour chaque quiz, les entrées qui atteignent 10 photos utilisables
 * avec les sources actuelles, puis avec la recherche élargie.
 * Usage : node scripts/count-test-photos.js [--quiz id] [--limit n]
 */
const fs = require("fs");
const path = require("path");
const { loadAllQuizzes, readyThreshold, isSingletonKind } = require("../server/services/testStockCatalog");
const { collectToday, collectWide } = require("../server/services/testPhotoSearch");

function arg(name, fallback = "") {
    const index = process.argv.indexOf(name);
    if (index < 0) return fallback;
    return process.argv[index + 1] || fallback;
}

async function main() {
    const only = arg("--quiz");
    const from = arg("--from");
    const limit = Number(arg("--limit", "0")) || 0;
    const outFile = arg("--out", path.join("/tmp", "quiquiz-photo-count.json"));
    let quizzes = loadAllQuizzes().filter((quiz) => !only || quiz.quizId === only);
    if (from) {
        const index = quizzes.findIndex((quiz) => quiz.quizId === from);
        if (index >= 0) quizzes = quizzes.slice(index);
    }
    const report = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, "utf8")) : { startedAt: new Date().toISOString(), quizzes: {} };
    if (!report.quizzes) report.quizzes = {};

    for (const quiz of quizzes) {
        const threshold = readyThreshold(quiz.kind);
        const row = {
            quizId: quiz.quizId,
            nom: quiz.nom,
            kind: quiz.kind,
            entries: quiz.entries.length,
            threshold,
            todayReady: 0,
            wideReady: 0,
            todayShort: [],
            wideShort: []
        };
        const entries = limit ? quiz.entries.slice(0, limit) : quiz.entries;
        for (const entry of entries) {
            let today = [];
            try {
                today = await collectToday(entry, Math.max(threshold, 12));
            } catch (error) {
                console.warn("[count]", quiz.quizId, entry.entryKey, error.message || error);
            }
            let wide = today;
            if (!isSingletonKind(quiz.kind) && today.length < threshold) {
                try {
                    wide = await collectWide(entry, today, Math.max(threshold, 12));
                } catch (error) {
                    console.warn("[count-wide]", quiz.quizId, entry.entryKey, error.message || error);
                }
            } else if (!isSingletonKind(quiz.kind) && today.length < 12) {
                try {
                    wide = await collectWide(entry, today, 12);
                } catch {
                    wide = today;
                }
            }
            if (today.length >= threshold) row.todayReady += 1;
            else row.todayShort.push({ key: entry.entryKey, n: today.length, nom: entry.nomCommun });
            if (wide.length >= threshold) row.wideReady += 1;
            else row.wideShort.push({ key: entry.entryKey, n: wide.length, nom: entry.nomCommun });
            process.stdout.write(
                `${quiz.quizId}\t${entry.index + 1}/${entries.length}\ttoday=${today.length}\twide=${wide.length}\t${entry.nomCommun}\n`
            );
        }
        if (limit) {
            row.sampled = entries.length;
        }
        report.quizzes[quiz.quizId] = row;
        fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
        console.log(
            `READY ${quiz.quizId} today ${row.todayReady}/${row.entries} wide ${row.wideReady}/${row.entries} (seuil ${threshold})`
        );
    }
    report.finishedAt = new Date().toISOString();
    fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
    console.log("wrote", outFile);
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
