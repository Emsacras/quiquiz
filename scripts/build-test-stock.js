#!/usr/bin/env node
/**
 * Construit ou étend la réserve photo des tests.
 * Une interruption laisse les quiz déjà écrits utilisables.
 *
 *   npm run test-stock
 *   npm run test-stock -- --quiz reptiles-france
 *   npm run test-stock -- --refresh
 *   npm run test-stock -- --legacy   (refait seulement les entrées de l'ancienne recherche)
 */
const { buildAllStocks, stockDiskEstimate, legacyQuizIds } = require("../server/services/testStockService");

function arg(name) {
    const index = process.argv.indexOf(name);
    if (index < 0) return "";
    return process.argv[index + 1] || "";
}

async function main() {
    const quizId = arg("--quiz");
    const extend = !process.argv.includes("--refresh");
    const legacyOnly = process.argv.includes("--legacy");
    if (legacyOnly) {
        const ids = legacyQuizIds().filter((id) => !quizId || id === quizId);
        console.log(`[test-stock] legacy ${ids.join(", ") || "none"}`);
    } else {
        console.log(`[test-stock] ${extend ? "extend" : "refresh"} ${quizId || "all quizzes"}`);
    }
    const counts = await buildAllStocks({ quizId, extend, legacyOnly });
    const disk = stockDiskEstimate();
    for (const row of Object.values(counts)) {
        console.log(
            `${row.quizId}\tready ${row.ready}/${row.total}\ttests=${row.openForTests ? "yes" : "no"}\tdaily=${row.openForDaily ? "yes" : "no"}`
        );
    }
    console.log(
        `[test-stock] metadata ${(disk.metadataBytes / 1024).toFixed(1)} KiB, cache cap ${(disk.cacheCapBytes / (1024 * 1024)).toFixed(0)} MiB`
    );
}

main().catch((error) => {
    console.error("[test-stock]", error && error.message ? error.message : error);
    process.exit(1);
});
