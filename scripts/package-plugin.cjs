const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

const root = path.resolve(__dirname, "..");
const manifestPath = path.join(root, "manifest.json");

// 与宿主 protocolCapabilities 对齐的精简协议-任务支持矩阵，供独立 CI 在无宿主环境下拦截非法组合
const PROTOCOL_CAPABILITIES = Object.freeze({
  chat: {
    protocols: ["openai-chat-completions"],
    stream: true,
  },
  translate: {
    protocols: ["openai-chat-completions", "dashscope-mt-uni"],
    stream: true,
    batch: true,
    protocolOverrides: {
      "dashscope-mt-uni": { stream: false },
    },
  },
  summarize: {
    protocols: ["openai-chat-completions"],
    stream: true,
  },
  dictionary: {
    protocols: ["openai-chat-completions"],
    stream: true,
  },
  detectLanguage: {
    protocols: ["openai-chat-completions"],
  },
  suggest: {
    protocols: ["openai-chat-completions"],
  },
  segmentSubtitle: {
    protocols: ["openai-chat-completions"],
  },
  evaluate: {
    protocols: ["openai-chat-completions"],
  },
  recognizeText: {
    protocols: ["openai-chat-completions", "paddleocr-async-v2"],
    coordinates: true,
  },
  parseImage: {
    protocols: [
      "openai-chat-completions",
      "dashscope-omni-vision",
      "paddleocr-async-v2",
    ],
    coordinates: true,
    protocolOverrides: {
      "dashscope-omni-vision": { coordinates: false },
    },
  },
  analyzeLayout: {
    protocols: ["openai-chat-completions"],
    coordinates: true,
  },
  transcribe: {
    protocols: [
      "openai-audio-transcriptions",
      "openai-audio-transcriptions-json",
      "dashscope-multimodal-asr",
      "dashscope-omni-transcribe",
    ],
    timestamps: true,
    protocolOverrides: {
      "dashscope-omni-transcribe": { timestamps: false },
    },
  },
  synthesizeSpeech: {
    protocols: ["openai-audio-speech"],
  },
});

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function getProtocolSupport(task, protocol) {
  const base = PROTOCOL_CAPABILITIES[task];
  if (!base || !base.protocols.includes(protocol)) return null;
  const override = base.protocolOverrides?.[protocol];
  return override ? { ...base, ...override } : base;
}

function validateManifest(manifest) {
  if (!isPlainObject(manifest)) {
    throw new Error("manifest.json must be a JSON object");
  }
  if (
    Object.hasOwn(manifest, "manifestVersion") ||
    Object.hasOwn(manifest, "rulesVersion")
  ) {
    throw new Error("Deprecated manifestVersion/rulesVersion fields are not allowed");
  }
  if (!/^[a-z][a-z0-9-]{1,100}$/.test(manifest.id || "")) {
    throw new Error("Invalid plugin id");
  }
  if (
    typeof manifest.version !== "string" ||
    !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(manifest.version)
  ) {
    throw new Error("Invalid plugin version");
  }
  // 保留既有发布版本基线（>= 1.0.1），防止低于基线的版本绕过 workflow 跳过条件进入发布
  const [major, minor, patch] = manifest.version.split(".").map(Number);
  if (major === 0 || (major === 1 && minor === 0 && patch === 0)) {
    throw new Error("Plugin version is below the release baseline");
  }
  if (![1, 2, 3].includes(manifest.apiVersion)) {
    throw new Error(`Unsupported apiVersion: ${manifest.apiVersion}`);
  }
  if (!Array.isArray(manifest.services) || manifest.services.length === 0) {
    throw new Error("manifest.json must declare at least one service");
  }

  const serviceIds = new Set();
  for (const service of manifest.services) {
    if (
      !service?.id ||
      typeof service.id !== "string" ||
      !/^[A-Za-z][\w-]{0,100}$/.test(service.id) ||
      UNSAFE_KEYS.has(service.id)
    ) {
      throw new Error("Service is missing a valid id");
    }
    if (serviceIds.has(service.id)) {
      throw new Error(`Duplicate service id: ${service.id}`);
    }
    serviceIds.add(service.id);
    if (service?.implementation?.kind !== "declarative") {
      throw new Error(
        `Only declarative services are supported (service: ${service.id})`,
      );
    }
    const rules = service.implementation.rules;
    if (
      !isPlainObject(rules) ||
      Object.hasOwn(rules, "manifestVersion") ||
      Object.hasOwn(rules, "rulesVersion") ||
      !["http", "protocol"].includes(rules.format) ||
      !isPlainObject(rules.handlers) ||
      Object.keys(rules.handlers).length === 0
    ) {
      throw new Error(
        `Declarative service ${service.id} must inline non-empty http/protocol rules`,
      );
    }

    // 校验所有已声明 handler，防止未被 capabilities 引用的规则携带非法协议或任务组合
    for (const [handlerName, handlerRule] of Object.entries(rules.handlers)) {
      if (
        !/^[A-Za-z_$][\w$]*$/.test(handlerName) ||
        UNSAFE_KEYS.has(handlerName) ||
        !isPlainObject(handlerRule)
      ) {
        throw new Error(`Invalid handler ${handlerName} in service ${service.id}`);
      }
      if (rules.format === "http") {
        if (
          !isPlainObject(handlerRule.request) ||
          !["json", "asset"].includes(handlerRule.response?.kind)
        ) {
          throw new Error(
            `HTTP handler ${service.id}/${handlerName} requires request object and json/asset response`,
          );
        }
        continue;
      }
      const support = getProtocolSupport(handlerRule.task, handlerRule.protocol);
      if (!support) {
        throw new Error(
          `Unsupported protocol/task combination (${handlerRule.protocol}/${handlerRule.task}) in ${service.id}/${handlerName}`,
        );
      }
      if (
        !isPlainObject(handlerRule.request) ||
        handlerRule.request.baseUrl === undefined ||
        handlerRule.request.model === undefined
      ) {
        throw new Error(
          `Protocol handler ${service.id}/${handlerName} requires request.baseUrl and request.model`,
        );
      }
    }

    if (
      !isPlainObject(service.capabilities) ||
      Object.keys(service.capabilities).length === 0
    ) {
      throw new Error(`Service ${service.id} must declare capabilities`);
    }
    for (const [cap, descriptor] of Object.entries(service.capabilities)) {
      if (!Object.hasOwn(PROTOCOL_CAPABILITIES, cap)) {
        throw new Error(`Unsupported capability ${cap} in service ${service.id}`);
      }
      const handlerName = descriptor?.handler;
      if (!handlerName || !Object.hasOwn(rules.handlers, handlerName)) {
        throw new Error(
          `Missing handler ${handlerName} for ${service.id}/${cap}`,
        );
      }
      if (rules.format === "http") {
        if ((descriptor.outputModes || []).includes("stream")) {
          throw new Error(
            `HTTP rules do not support streaming for ${service.id}/${cap}`,
          );
        }
        continue;
      }
      const handlerRule = rules.handlers[handlerName];
      if (handlerRule.task !== cap) {
        throw new Error(
          `Protocol handler task mismatch for ${service.id}/${cap}`,
        );
      }
      const support = getProtocolSupport(cap, handlerRule.protocol);
      if (
        (descriptor.coordinates && !support.coordinates) ||
        (descriptor.timestamps && !support.timestamps) ||
        (descriptor.batch?.supported && !support.batch) ||
        ((descriptor.outputModes || []).includes("stream") && !support.stream)
      ) {
        throw new Error(
          `Unsupported protocol capability features for ${service.id}/${cap} (${handlerRule.protocol})`,
        );
      }
    }
  }

  if (manifest.icon !== undefined) {
    if (
      !isPlainObject(manifest.icon) ||
      !["image/png", "image/jpeg", "image/webp"].includes(
        manifest.icon.mimeType,
      ) ||
      typeof manifest.icon.data !== "string" ||
      !/^[A-Za-z0-9+/=\s]+$/.test(manifest.icon.data)
    ) {
      throw new Error("Inline icon must be a valid base64 PNG/JPEG/WebP object");
    }
  }

  return manifest;
}

function validateAndPackage(outDir = path.join(root, "dist")) {
  const rawText = fs.readFileSync(manifestPath, "utf8");
  const manifest = validateManifest(JSON.parse(rawText));

  const normalized = Buffer.from(
    JSON.stringify(manifest, null, 2) + "\n",
    "utf8",
  );
  if (normalized.length > 2 * 1024 * 1024) {
    throw new Error("Single-file declarative manifest exceeds 2 MiB");
  }

  fs.mkdirSync(outDir, { recursive: true });
  const fileName = `${manifest.id}-${manifest.version}.json`;
  const outFile = path.join(outDir, fileName);
  fs.writeFileSync(outFile, normalized);
  const sha256 = createHash("sha256").update(normalized).digest("hex");
  return {
    id: manifest.id,
    version: manifest.version,
    fileName,
    outFile,
    sha256,
    bytes: normalized,
  };
}

if (require.main === module) {
  const outDir = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.join(root, "dist");
  const result = validateAndPackage(outDir);
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `id=${result.id}\nversion=${result.version}\nfilename=${result.fileName}\n`,
      "utf8",
    );
  }
  console.log(result.version);
}

module.exports = { validateManifest, validateAndPackage };
