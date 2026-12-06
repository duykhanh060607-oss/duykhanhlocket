/**
 * ============================================================================
 * PUBLIC DATA & HEADER SANDBOX HANDLER
 * Tương thích: Surge, Loon, Stash, Shadowrocket
 * Mục đích: Xử lý dữ liệu JSON công khai và Header phục vụ hiển thị/kiểm thử
 * ============================================================================
 */

// ----------------------------------------------------------------------------
// 1. CONFIG
// ----------------------------------------------------------------------------
const CONFIG = {
  DEBUG: true,
  SCRIPT_NAME: "PublicDataHandler",

  // Chỉ cho phép chỉnh sửa các path nằm trong allowlist này
  JSON_RULES: [
    { path: "meta.language", action: "set", value: "vi-VN" },
    { path: "article.title", action: "set", value: "[TEST] Tiêu đề bài viết công khai" },
    { path: "article.tags", action: "set", value: ["public", "sandbox", "v2"] },
    { path: "article.deprecated_note", action: "delete" }
  ],

  HEADER_RULES: {
    set: {
      "X-Content-Language": "vi-VN",
      "X-Test-Environment": "Staging-Sandbox"
    },
    delete: [
      "X-Powered-By",
      "X-Debug-Internal"
    ]
  },

  // Danh sách đen tuyệt đối không được đụng
  PROTECTED_HEADERS: [
    "authorization",
    "cookie",
    "set-cookie",
    "x-api-key",
    "x-auth-token",
    "proxy-authorization",
    "www-authenticate"
  ],

  // Chặn Prototype Pollution
  FORBIDDEN_KEYS: ["__proto__", "constructor", "prototype"]
};

// ----------------------------------------------------------------------------
// 2. LOGGING
// ----------------------------------------------------------------------------
const Logger = {
  info: (msg) => {
    if (CONFIG.DEBUG) console.log(`[${CONFIG.SCRIPT_NAME}] [INFO] ${msg}`);
  },
  warn: (msg) => {
    if (CONFIG.DEBUG) console.log(`[${CONFIG.SCRIPT_NAME}] [WARN] ${msg}`);
  },
  error: (msg) => {
    console.log(`[${CONFIG.SCRIPT_NAME}] [ERROR] ${msg}`);
  }
};

// ----------------------------------------------------------------------------
// 3. VALIDATION
// ----------------------------------------------------------------------------
function isValidJsonString(str) {
  if (typeof str !== "string" || str.trim() === "") return false;
  const trimmed = str.trim();
  return (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
         (trimmed.startsWith("[") && trimmed.endsWith("]"));
}

function isSafePath(path) {
  if (typeof path !== "string" || path.trim() === "") return false;
  const parts = path.split(".");
  return parts.every(p => p && !CONFIG.FORBIDDEN_KEYS.includes(p.toLowerCase()));
}

// ----------------------------------------------------------------------------
// 4. JSON PROCESSING
// ----------------------------------------------------------------------------
function applyNestedRule(obj, rule) {
  if (!obj || typeof obj !== "object" || !isSafePath(rule.path)) {
    Logger.warn(`Bỏ qua rule không an toàn hoặc không hợp lệ: ${rule.path}`);
    return false;
  }

  const keys = rule.path.split(".");
  let current = obj;

  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i];
    if (current[key] === undefined || current[key] === null || typeof current[key] !== "object") {
      Logger.warn(`Bỏ qua rule '${rule.path}': Không tìm thấy nhánh cha '${key}'.`);
      return false;
    }
    // Chặn prototype pollution ở mọi cấp
    if (CONFIG.FORBIDDEN_KEYS.includes(key.toLowerCase())) {
      Logger.warn(`Phát hiện key nguy hiểm: ${key}`);
      return false;
    }
    current = current[key];
  }

  const targetKey = keys[keys.length - 1];
  if (CONFIG.FORBIDDEN_KEYS.includes(targetKey.toLowerCase())) {
    Logger.warn(`Phát hiện target key nguy hiểm: ${targetKey}`);
    return false;
  }

  if (rule.action === "set") {
    current[targetKey] = rule.value;
    Logger.info(`Đã cập nhật trường '${rule.path}'`);
    return true;
  }

  if (rule.action === "delete") {
    if (Object.prototype.hasOwnProperty.call(current, targetKey)) {
      delete current[targetKey];
      Logger.info(`Đã xóa trường '${rule.path}'`);
      return true;
    }
    Logger.warn(`Trường '${rule.path}' không tồn tại để xóa`);
    return false;
  }

  return false;
}

function processJsonBody(rawBody) {
  if (!isValidJsonString(rawBody)) {
    Logger.warn("Body rỗng hoặc không phải JSON hợp lệ. Giữ nguyên Body.");
    return rawBody;
  }

  let parsedData;
  try {
    parsedData = JSON.parse(rawBody);
  } catch (e) {
    Logger.error(`JSON.parse thất bại: ${e.message}`);
    return rawBody;
  }

  let modifiedCount = 0;

  CONFIG.JSON_RULES.forEach((rule) => {
    if (Array.isArray(parsedData)) {
      parsedData.forEach((item) => {
        if (applyNestedRule(item, rule)) modifiedCount++;
      });
    } else if (typeof parsedData === "object" && parsedData !== null) {
      if (applyNestedRule(parsedData, rule)) modifiedCount++;
    }
  });

  Logger.info(`Hoàn tất xử lý JSON. Số thao tác thành công: ${modifiedCount}`);
  return JSON.stringify(parsedData);
}

// ----------------------------------------------------------------------------
// 5. HEADER PROCESSING
// ----------------------------------------------------------------------------
function processHeaders(originalHeaders) {
  if (!originalHeaders || typeof originalHeaders !== "object") return {};

  const headers = Object.assign({}, originalHeaders);
  const deleteListLower = CONFIG.HEADER_RULES.delete.map(h => h.toLowerCase());

  // Xóa header
  Object.keys(headers).forEach((key) => {
    const lowerKey = key.toLowerCase();
    if (CONFIG.PROTECTED_HEADERS.includes(lowerKey)) return;

    if (deleteListLower.includes(lowerKey)) {
      delete headers[key];
      Logger.info(`Đã xóa Header: ${key}`);
    }
  });

  // Set header
  Object.keys(CONFIG.HEADER_RULES.set).forEach((targetKey) => {
    const lowerTarget = targetKey.toLowerCase();
    if (CONFIG.PROTECTED_HEADERS.includes(lowerTarget)) {
      Logger.warn(`Từ chối can thiệp Header bảo mật: ${targetKey}`);
      return;
    }

    const existingKey = Object.keys(headers).find(k => k.toLowerCase() === lowerTarget);
    const keyToUse = existingKey || targetKey;
    headers[keyToUse] = CONFIG.HEADER_RULES.set[targetKey];
    Logger.info(`Đã thiết lập Header: ${keyToUse}`);
  });

  return headers;
}

// ----------------------------------------------------------------------------
// 6. MAIN EXECUTION
// ----------------------------------------------------------------------------
(function main() {
  let isDoneCalled = false;

  const safeDone = (payload) => {
    if (!isDoneCalled) {
      isDoneCalled = true;
      $done(payload);
    }
  };

  const isResponse = typeof $response !== "undefined" && $response !== null;
  const targetObj = isResponse ? $response : (typeof $request !== "undefined" ? $request : null);

  if (!targetObj) {
    Logger.error("Không tìm thấy ngữ cảnh $request hoặc $response.");
    safeDone({});
    return;
  }

  try {
    Logger.info(`Bắt đầu xử lý HTTP ${isResponse ? "Response" : "Request"}`);

    const updatedHeaders = processHeaders(targetObj.headers || {});
    const updatedBody = processJsonBody(targetObj.body || "");

    safeDone({
      headers: updatedHeaders,
      body: updatedBody
    });
  } catch (err) {
    Logger.error(`Lỗi thực thi: ${err.message}. Trả về dữ liệu gốc.`);
    safeDone({
      headers: targetObj.headers,
      body: targetObj.body
    });
  }
})();
