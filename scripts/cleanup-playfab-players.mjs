#!/usr/bin/env node
/**
 * Script seguro de auditoria e limpeza de contas fantasmas no PlayFab.
 *
 * Uso:
 *   1) Modo auditoria (dry-run — NÃO apaga nada):
 *      $env:PLAYFAB_SECRET_KEY="SUA_SECRET_KEY"
 *      node scripts/cleanup-playfab-players.mjs
 *
 *   2) Salvar relatório detalhado em JSON para inspeção:
 *      node scripts/cleanup-playfab-players.mjs --report cleanup-report.json
 *
 *   3) Apagar APENAS contas descartáveis antigas ("semedv*", exceto "semedvisitante"):
 *      node scripts/cleanup-playfab-players.mjs --execute
 *
 *   4) Apagar "semedv*" + contas banidas/órfãs fora do roster oficial:
 *      node scripts/cleanup-playfab-players.mjs --execute --include-orphans
 *
 * Segurança:
 * - Nunca salva a Secret Key em arquivo.
 * - Exige confirmação interativa ("CONFIRMAR") antes de excluir qualquer conta.
 * - Protege sempre a conta de serviço "semedvisitante" (1B2E1517154B2D49) e todos os
 *   PlayFabIds presentes no roster oficial (SEMED_STUDENT_ROSTER_V1).
 */

import fs from "node:fs";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const TITLE_ID = (process.env.PLAYFAB_TITLE_ID || process.env.VITE_PLAYFAB_TITLE_ID || "186F63").trim();
const SECRET_KEY = (process.env.PLAYFAB_SECRET_KEY || "").trim();
const ROSTER_SHARED_GROUP_ID = "SEMED_STUDENT_ROSTER_V1";
const SERVICE_PLAYFAB_ID = "1B2E1517154B2D49";
const SERVICE_USERNAME = "semedvisitante";

const args = new Set(process.argv.slice(2));
const EXECUTE = args.has("--execute");
const INCLUDE_ORPHANS = args.has("--include-orphans");
const AUTO_YES = args.has("--yes");

const reportArgIdx = process.argv.indexOf("--report");
let REPORT_PATH = null;
if (reportArgIdx !== -1) {
  const candidate = process.argv[reportArgIdx + 1];
  if (!candidate || candidate.startsWith("--")) {
    console.error("Erro: especifique um caminho válido após --report (ex.: --report cleanup-report.json).");
    process.exit(1);
  }
  REPORT_PATH = candidate;
}

if (!SECRET_KEY) {
  console.error("Erro: defina a variável de ambiente PLAYFAB_SECRET_KEY antes de executar.");
  console.error('Exemplo PowerShell: $env:PLAYFAB_SECRET_KEY="SUA_SECRET_KEY"');
  process.exit(1);
}

const BASE_URL = `https://${TITLE_ID}.playfabapi.com`;

async function callPlayFab(area, endpoint, body = {}) {
  const maxAttempts = 3;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(`${BASE_URL}/${area}/${endpoint}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-SecretKey": SECRET_KEY,
      },
      body: JSON.stringify(body),
    });

    if (res.status === 429 && attempt + 1 < maxAttempts) {
      const retryHeader = res.headers?.get?.("Retry-After");
      const retrySec = Number(retryHeader);
      const delayMs =
        Number.isFinite(retrySec) && retrySec > 0
          ? Math.min(15000, Math.round(retrySec * 1000))
          : 1000 * (attempt + 1);
      await sleep(delayMs);
      continue;
    }

    const json = await res.json().catch(() => null);
    if (!res.ok || !json || json.code !== 200) {
      const msg = json?.errorMessage || json?.error || `HTTP ${res.status}`;
      throw new Error(`PlayFab ${area}/${endpoint} falhou: ${msg}`);
    }
    return json.data;
  }
  throw new Error(`PlayFab ${area}/${endpoint} falhou após múltiplas tentativas.`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchRosterPlayFabIds() {
  const data = await callPlayFab("Server", "GetSharedGroupData", {
    SharedGroupId: ROSTER_SHARED_GROUP_ID,
    GetMembers: true,
  });

  const rosterIds = new Set();
  const rosterNicks = new Set();
  const entries = data?.Data || {};

  for (const [key, entry] of Object.entries(entries)) {
    try {
      const parsed = JSON.parse(entry?.Value || "{}");
      const pfId = String(parsed.playfabId || parsed.id || "").trim().toUpperCase();
      if (pfId && !pfId.startsWith("PF_LOCAL_")) {
        rosterIds.add(pfId);
      }
      const nickNorm = String(parsed.nickNormalized || key || "").trim().toLowerCase();
      if (nickNorm) rosterNicks.add(nickNorm);
    } catch {
      // ignora entrada malformada
    }
  }

  return { rosterIds, rosterNicks, totalEntries: Object.keys(entries).length };
}

async function findAllPlayersSegmentId() {
  const segData = await callPlayFab("Admin", "GetAllSegments", {});
  const segments = segData?.Segments || [];
  const exact = segments.find((s) => /^all\s*players$/i.test(String(s.Name || "")));
  if (exact) return exact.Id;
  const fallback = segments.find((s) => /all/i.test(String(s.Name || "")));
  if (fallback) return fallback.Id;
  if (segments.length > 0) return segments[0].Id;
  throw new Error("Nenhum segmento encontrado no PlayFab (GetAllSegments retornou vazio).");
}

function parseSegmentFragmentText(text) {
  const players = [];
  const rawLines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (rawLines.length === 0) return players;

  // Caso 1: NDJSON ou JSON
  const firstTrim = rawLines[0].trim();
  if (firstTrim.startsWith("{") || firstTrim.startsWith("[")) {
    if (firstTrim.startsWith("[")) {
      try {
        const arr = JSON.parse(text);
        if (Array.isArray(arr)) return arr;
      } catch {
        // tenta linha a linha abaixo
      }
    }
    for (const line of rawLines) {
      try {
        const obj = JSON.parse(line);
        if (obj && typeof obj === "object") players.push(obj);
      } catch {
        // ignora linha inválida
      }
    }
    return players;
  }

  // Caso 2: TSV (formato oficial do ExportPlayersInSegment do PlayFab)
  const headers = rawLines[0].split("\t").map((h) => h.trim().replace(/^"|"$/g, ""));
  const findCol = (...names) =>
    headers.findIndex((h) => names.some((n) => h.toLowerCase() === n.toLowerCase()));

  const idxPlayerId = findCol("PlayerId", "PlayFabId", "TitlePlayerAccountId", "Id");
  const idxDisplayName = findCol("DisplayName");
  const idxCreated = findCol("Created");
  const idxLastLogin = findCol("LastLogin");
  const idxBannedUntil = findCol("BannedUntil");
  const idxLinkedAccounts = findCol("LinkedAccounts");
  const idxUsername = findCol("Username", "PlayFabUsername");

  for (let i = 1; i < rawLines.length; i++) {
    const cols = rawLines[i].split("\t");
    const getVal = (idx) =>
      idx >= 0 && idx < cols.length ? cols[idx].trim().replace(/^"|"$/g, "") : "";

    const playerId = getVal(idxPlayerId);
    if (!playerId) continue;

    let linkedAccounts = [];
    const rawLinked = getVal(idxLinkedAccounts);
    if (rawLinked && (rawLinked.startsWith("[") || rawLinked.startsWith("{"))) {
      try {
        const parsed = JSON.parse(rawLinked.replace(/""/g, '"'));
        linkedAccounts = Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        // ignora
      }
    }
    const directUsername = getVal(idxUsername);
    if (directUsername && !linkedAccounts.some((a) => a?.Username)) {
      linkedAccounts.push({ Platform: "PlayFab", Username: directUsername });
    }

    players.push({
      PlayerId: playerId,
      DisplayName: getVal(idxDisplayName) || null,
      Created: getVal(idxCreated) || null,
      LastLogin: getVal(idxLastLogin) || null,
      BannedUntil: getVal(idxBannedUntil) || null,
      LinkedAccounts: linkedAccounts,
    });
  }

  return players;
}

async function fetchAllPlayerProfiles(segmentId) {
  // PlayFab aposentou Admin/GetPlayersInSegment (HTTP 404); usa o fluxo oficial ExportPlayersInSegment + GetSegmentExport
  const startRes = await callPlayFab("Admin", "ExportPlayersInSegment", {
    SegmentId: segmentId,
  });
  const exportId = startRes?.ExportId;
  if (!exportId) {
    throw new Error("Admin/ExportPlayersInSegment não retornou ExportId.");
  }

  let indexUrl = null;
  for (let attempt = 0; attempt < 60; attempt++) {
    const status = await callPlayFab("Admin", "GetSegmentExport", {
      ExportId: exportId,
    });
    const state = String(status?.State || "");
    if (state === "Complete" && status?.IndexUrl) {
      indexUrl = status.IndexUrl;
      break;
    }
    if (state === "Failed" || state === "Error") {
      throw new Error(`Exportação do segmento falhou no PlayFab (State=${state}).`);
    }
    if (attempt === 0 || attempt % 5 === 0) {
      console.log(`    -> Aguardando exportação do PlayFab (estado: ${state || "InProgress"})...`);
    }
    await sleep(2000);
  }

  if (!indexUrl) {
    throw new Error("Timeout aguardando conclusão do Admin/GetSegmentExport.");
  }

  const idxRes = await fetch(indexUrl);
  if (!idxRes.ok) {
    throw new Error(`Falha ao baixar IndexUrl do segmento: HTTP ${idxRes.status}`);
  }
  const idxText = await idxRes.text();
  const fragmentUrls = idxText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^https?:\/\//i.test(l));

  // Se o próprio IndexUrl já contiver os dados diretamente (fallback defensivo)
  if (fragmentUrls.length === 0) {
    return parseSegmentFragmentText(idxText);
  }

  const players = [];
  for (const fragUrl of fragmentUrls) {
    const fragRes = await fetch(fragUrl);
    if (!fragRes.ok) {
      throw new Error(`Falha ao baixar fragmento da exportação: HTTP ${fragRes.status}`);
    }
    const fragText = await fragRes.text();
    players.push(...parseSegmentFragmentText(fragText));
  }

  return players;
}

async function fetchUsernameViaAccountInfo(playFabId) {
  try {
    const info = await callPlayFab("Admin", "GetUserAccountInfo", {
      PlayFabId: playFabId,
    });
    return String(info?.UserInfo?.Username || "").trim().toLowerCase();
  } catch {
    return "";
  }
}

const PROTECTED_ADMIN_USERNAMES = new Set(["adm", "josiney", "quemuel", "zheret", "lord"]);

function isServiceOrAdminProfile(profile) {
  const pfId = String(profile.PlayerId || "").trim().toUpperCase();
  const displayName = String(profile.DisplayName || "").trim().toLowerCase();
  const linked = Array.isArray(profile.LinkedAccounts) ? profile.LinkedAccounts : [];
  const username = String(
    linked.find((a) => a.Platform === "PlayFab")?.Username ||
      linked.find((a) => a.Username)?.Username ||
      "",
  )
    .trim()
    .toLowerCase();

  if (pfId === SERVICE_PLAYFAB_ID || username === SERVICE_USERNAME) {
    return { match: true, reason: "conta de serviço semedvisitante" };
  }
  if (
    PROTECTED_ADMIN_USERNAMES.has(username) ||
    username.startsWith("admin") ||
    displayName.includes("[adm]")
  ) {
    return { match: true, reason: "conta administrativa" };
  }
  return { match: false, username };
}

async function main() {
  console.log(`Title ID: ${TITLE_ID}`);
  console.log(`Modo: ${EXECUTE ? "EXECUÇÃO (exclusão real após confirmação)" : "DRY-RUN (somente leitura)"}`);
  console.log("1/3 Lendo roster oficial no SharedGroup...");

  const roster = await fetchRosterPlayFabIds();
  console.log(`    -> ${roster.totalEntries} entradas no roster (${roster.rosterIds.size} PlayFabIds válidos).`);

  console.log("2/3 Buscando segmento 'All Players' e listando todas as contas...");
  const segmentId = await findAllPlayersSegmentId();
  const allPlayers = await fetchAllPlayerProfiles(segmentId);
  console.log(`    -> ${allPlayers.length} contas encontradas no PlayFab.`);

  const keepRoster = [];
  const keepServiceAdmin = [];
  const deleteDisposable = [];
  const deleteOrphans = [];

  const missingUsernameCandidates = allPlayers.filter((p) => {
    const pfId = String(p.PlayerId || "").trim().toUpperCase();
    if (!pfId || roster.rosterIds.has(pfId)) return false;
    const sc = isServiceOrAdminProfile(p);
    return !sc.match && !sc.username;
  });

  if (missingUsernameCandidates.length > 0) {
    console.log(
      `    -> Enriquecendo username de ${missingUsernameCandidates.length} contas fora do roster...`,
    );
    const BATCH = 5;
    for (let i = 0; i < missingUsernameCandidates.length; i += BATCH) {
      const slice = missingUsernameCandidates.slice(i, i + BATCH);
      await Promise.all(
        slice.map(async (p) => {
          const uname = await fetchUsernameViaAccountInfo(String(p.PlayerId || "").trim());
          if (uname) {
            p.LinkedAccounts = [
              ...(Array.isArray(p.LinkedAccounts) ? p.LinkedAccounts : []),
              { Platform: "PlayFab", Username: uname },
            ];
          }
        }),
      );
      if (i + BATCH < missingUsernameCandidates.length) {
        await sleep(200);
      }
    }
  }

  for (const p of allPlayers) {
    const pfId = String(p.PlayerId || "").trim().toUpperCase();
    const serviceCheck = isServiceOrAdminProfile(p);
    const username = serviceCheck.username || "";
    const isBanned = Boolean(p.BannedUntil);

    const summary = {
      playFabId: pfId,
      username: username || null,
      displayName: p.DisplayName || null,
      created: p.Created || null,
      lastLogin: p.LastLogin || null,
      bannedUntil: p.BannedUntil || null,
    };

    if (serviceCheck.match) {
      keepServiceAdmin.push({ ...summary, reason: serviceCheck.reason });
      continue;
    }

    if (roster.rosterIds.has(pfId)) {
      keepRoster.push(summary);
      continue;
    }

    // Antigas contas descartáveis geradas pelo fallback de visitante ("semedv*")
    if (username.startsWith("semedv") && username !== SERVICE_USERNAME) {
      deleteDisposable.push({ ...summary, reason: "conta descartável semedv*" });
      continue;
    }

    deleteOrphans.push({
      ...summary,
      reason: isBanned ? "conta banida fora do roster" : "conta fora do roster oficial",
    });
  }

  console.log("\n3/3 Resultado da auditoria:");
  console.log(`  [MANTER] Alunos no roster oficial:        ${keepRoster.length}`);
  console.log(`  [MANTER] Serviço / ADM protegidos:        ${keepServiceAdmin.length}`);
  console.log(`  [EXCLUIR] Descartáveis semedv*:           ${deleteDisposable.length}`);
  console.log(
    `  [${INCLUDE_ORPHANS ? "EXCLUIR" : "REVISAR"}] Banidas / fora do roster:     ${deleteOrphans.length}`,
  );

  if (REPORT_PATH) {
    const reportPayload = {
      generatedAt: new Date().toISOString(),
      titleId: TITLE_ID,
      totals: {
        playfabTotal: allPlayers.length,
        keepRoster: keepRoster.length,
        keepServiceAdmin: keepServiceAdmin.length,
        deleteDisposable: deleteDisposable.length,
        orphansOutsideRoster: deleteOrphans.length,
      },
      keepServiceAdmin,
      keepRoster,
      deleteDisposable,
      deleteOrphans,
    };
    fs.writeFileSync(REPORT_PATH, JSON.stringify(reportPayload, null, 2), "utf8");
    console.log(`\nRelatório salvo em: ${REPORT_PATH}`);
  }

  const targets = INCLUDE_ORPHANS ? [...deleteDisposable, ...deleteOrphans] : [...deleteDisposable];

  if (!EXECUTE) {
    console.log("\nDry-run concluído. Nenhuma conta foi alterada.");
    console.log("Para excluir apenas as contas 'semedv*', rode com --execute.");
    console.log("Para excluir também banidas/órfãs após revisar o relatório, rode com --execute --include-orphans.");
    return;
  }

  if (targets.length === 0) {
    console.log("\nNenhuma conta elegível para exclusão com os filtros atuais.");
    return;
  }

  if (!AUTO_YES) {
    const rl = readline.createInterface({ input, output });
    const answer = await rl.question(
      `\nATENÇÃO: ${targets.length} conta(s) serão EXCLUÍDAS DEFINITIVAMENTE do PlayFab.\nDigite CONFIRMAR para prosseguir: `,
    );
    rl.close();
    if (answer.trim() !== "CONFIRMAR") {
      console.log("Operação cancelada pelo usuário.");
      return;
    }
  }

  console.log(`\nExcluindo ${targets.length} conta(s)...`);
  let deleted = 0;
  let failed = 0;

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    try {
      await callPlayFab("Admin", "DeleteMasterPlayerAccount", {
        PlayFabId: t.playFabId,
      });
      deleted++;
      if ((i + 1) % 25 === 0 || i + 1 === targets.length) {
        console.log(`  Progresso: ${i + 1}/${targets.length} (excluídas: ${deleted}, falhas: ${failed})`);
      }
      // Pausa curta para evitar rate limit (429) na Admin API
      await sleep(120);
    } catch (err) {
      failed++;
      console.error(`  Falha ao excluir ${t.playFabId} (${t.username || "sem username"}): ${err.message}`);
      await sleep(400);
    }
  }

  console.log(`\nConcluído. Excluídas: ${deleted} | Falhas: ${failed}`);
}

main().catch((err) => {
  console.error("Erro fatal:", err.message);
  process.exit(1);
});
