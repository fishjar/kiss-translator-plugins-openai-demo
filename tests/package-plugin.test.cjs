const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  validateManifest,
  validateAndPackage,
} = require("../scripts/package-plugin.cjs");

const baseManifest = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "../manifest.json"), "utf8"),
);

function cloneManifest() {
  return structuredClone(baseManifest);
}

test("current manifest passes validation and packages into a single JSON file", () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "demo-packager-"));
  try {
    const result = validateAndPackage(outDir);
    assert.equal(result.id, baseManifest.id);
    assert.equal(result.version, baseManifest.version);
    assert.equal(result.fileName, `${baseManifest.id}-${baseManifest.version}.json`);
    assert.ok(fs.existsSync(result.outFile));
    assert.match(result.sha256, /^[a-f0-9]{64}$/);
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test("rejects unknown built-in protocol", () => {
  const manifest = cloneManifest();
  manifest.services[0].implementation.rules.handlers.chat.protocol =
    "nonexistent-protocol";
  assert.throws(
    () => validateManifest(manifest),
    /Unsupported protocol\/task combination/,
  );
});

test("rejects host-disallowed protocol and task combinations", () => {
  const chatWithSpeechProtocol = cloneManifest();
  chatWithSpeechProtocol.services[0].implementation.rules.handlers.chat.protocol =
    "openai-audio-speech";
  assert.throws(
    () => validateManifest(chatWithSpeechProtocol),
    /Unsupported protocol\/task combination/,
  );

  const transcribeWithChatProtocol = cloneManifest();
  transcribeWithChatProtocol.services[1].implementation.rules = {
    format: "protocol",
    handlers: {
      transcribe: {
        protocol: "openai-chat-completions",
        task: "transcribe",
        request: {
          baseUrl: { $ref: "config.baseUrl" },
          model: { $ref: "config.model" },
        },
      },
    },
  };
  assert.throws(
    () => validateManifest(transcribeWithChatProtocol),
    /Unsupported protocol\/task combination/,
  );
});

test("rejects unsupported protocol capability features and HTTP streaming", () => {
  const streamSubtitle = cloneManifest();
  streamSubtitle.services[0].capabilities.segmentSubtitle.outputModes = [
    "complete",
    "stream",
  ];
  assert.throws(
    () => validateManifest(streamSubtitle),
    /Unsupported protocol capability features/,
  );

  const streamDashscopeMt = cloneManifest();
  streamDashscopeMt.services[0].implementation.rules.handlers.translate.protocol =
    "dashscope-mt-uni";
  assert.throws(
    () => validateManifest(streamDashscopeMt),
    /Unsupported protocol capability features/,
  );

  const streamHttp = cloneManifest();
  streamHttp.services[1].capabilities.transcribe.outputModes = ["stream"];
  assert.throws(
    () => validateManifest(streamHttp),
    /HTTP rules do not support streaming/,
  );
});

test("rejects invalid unreferenced handlers, missing request fields, and deprecated version fields", () => {
  const strayHandler = cloneManifest();
  strayHandler.services[0].implementation.rules.handlers.extra = {
    protocol: "unknown-proto",
    task: "chat",
    request: { baseUrl: "https://api.example.com", model: "demo" },
  };
  assert.throws(
    () => validateManifest(strayHandler),
    /Unsupported protocol\/task combination/,
  );

  const missingModel = cloneManifest();
  delete missingModel.services[0].implementation.rules.handlers.chat.request.model;
  assert.throws(
    () => validateManifest(missingModel),
    /requires request\.baseUrl and request\.model/,
  );

  const deprecatedField = cloneManifest();
  deprecatedField.manifestVersion = 2;
  assert.throws(
    () => validateManifest(deprecatedField),
    /Deprecated manifestVersion\/rulesVersion/,
  );
});

test("enforces strict semver without leading zeros and >= 1.0.1 release baseline", () => {
  for (const valid of ["1.0.1", "1.1.0", "2.0.0", "10.20.30"]) {
    const manifest = cloneManifest();
    manifest.version = valid;
    assert.equal(validateManifest(manifest).version, valid);
  }

  for (const invalidFormat of ["02.0.0", "1.02.0", "1.0.01", "1.0", "v2.0.0", ""]) {
    const manifest = cloneManifest();
    manifest.version = invalidFormat;
    assert.throws(() => validateManifest(manifest), /Invalid plugin version/);
  }

  for (const belowBaseline of ["0.0.0", "0.1.0", "0.9.9", "1.0.0"]) {
    const manifest = cloneManifest();
    manifest.version = belowBaseline;
    assert.throws(
      () => validateManifest(manifest),
      /Plugin version is below the release baseline/,
    );
  }
});
