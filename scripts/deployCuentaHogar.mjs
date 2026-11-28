import { spawnSync } from "node:child_process";
import auth from "firebase-tools/lib/auth.js";
import authGuard from "firebase-tools/lib/requireAuth.js";
import hosting from "firebase-tools/lib/gcp/apphosting.js";
import backends from "firebase-tools/lib/apphosting/backend.js";
import rollout from "firebase-tools/lib/apphosting/rollout.js";

const project = "negocio-facil-page";
const backendId = "cuenta-hogar";
const shaPattern = /^[a-f0-9]{40}$/;
const [candidate, mode, ...extra] = process.argv.slice(2);
let phase = "Verificación previa";

async function activeCommits(backend, location) {
  const traffic = await hosting.getTraffic(project, location, backendId);
  const splits = traffic.current?.splits;
  if (!Array.isArray(splits) || !splits.length) throw Error("Tráfico activo desconocido.");
  const prefix = backend.name + "/builds/";
  // El tráfico también referencia este proyecto mediante su número de Firebase.
  const numericPrefix = prefix.replace("projects/" + project + "/", "projects/299069933840/");
  const commits = new Set();
  let total = 0;
  for (const { percent, build } of splits) {
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) throw Error("Porcentaje de tráfico inválido.");
    if (percent === 0) continue;
    const activePrefix = build?.startsWith(numericPrefix) ? numericPrefix : prefix;
    if (!build?.startsWith(activePrefix) || !/^[\w-]+$/.test(build.slice(activePrefix.length))) throw Error("Build activo desconocido.");
    const info = await hosting.getBuild(project, location, backendId, build.slice(activePrefix.length));
    const sha = info.source?.codebase?.hash;
    if (info.name !== prefix + build.slice(activePrefix.length) || !shaPattern.test(sha ?? "")) throw Error("SHA sin verificar para " + build);
    console.log("Tráfico activo:", percent + "%", sha);
    commits.add(sha);
    total += percent;
  }
  if (total !== 100) throw Error("La distribución de tráfico no suma 100%.");
  return commits;
}

try {
  if (!shaPattern.test(candidate ?? "") || extra.length || (mode !== undefined && mode !== "--check")) {
    throw Error("Uso: npm run deploy:cuenta-hogar -- <SHA completo aprobado> [--check]");
  }
  const options = { project };
  const account = auth.getGlobalDefaultAccount();
  if (account) auth.setActiveAccount(options, account);
  await authGuard.requireAuth(options);
  const backend = await backends.getBackend(project, backendId);
  const { location } = hosting.parseBackendName(backend.name);
  const active = await activeCommits(backend, location);
  for (const sha of active) {
    const result = spawnSync("git", ["--no-replace-objects", "merge-base", "--is-ancestor", sha, candidate]);
    if (result.status === 1) throw Error("El candidato no incluye el SHA activo " + sha + " en el historial disponible.");
    if (result.status !== 0) throw Error("Git no pudo verificar el SHA activo " + sha + " contra el candidato.");
  }
  console.log("Ascendencia verificada para", candidate);
  if (mode !== "--check") {
    phase = "Rollout";
    await rollout.createRollout(backendId, project, undefined, candidate, true);
    phase = "Verificación posterior";
    const current = await activeCommits(backend, location);
    if (current.size !== 1 || !current.has(candidate)) throw Error("El SHA aprobado aún no recibe todo el tráfico.");
  }
} catch (error) {
  console.error(phase + " fallida para " + candidate + ": " + error.message);
  process.exitCode = 1;
}
