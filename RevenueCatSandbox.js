/**
 * ============================================================================
 * REVENUECAT SANDBOX TESTER
 * Mục đích: Chỉ đọc và mô phỏng trạng thái subscription trong môi trường Sandbox
 * TUYỆT ĐỐI KHÔNG sửa response production để cấp Premium trái phép
 * ============================================================================
 */

const CONFIG = {
  DEBUG: true,
  SCRIPT_NAME: "RevenueCatSandbox",
  // Chỉ cho phép chạy khi app_user_id bắt đầu bằng "sandbox_"
  ALLOWED_PREFIX: "sandbox_"
};

const Logger = {
  info: (msg) => { if (CONFIG.DEBUG) console.log(`[${CONFIG.SCRIPT_NAME}] [INFO] ${msg}`); },
  warn: (msg) => { if (CONFIG.DEBUG) console.log(`[${CONFIG.SCRIPT_NAME}] [WARN] ${msg}`); },
  error: (msg) => { console.log(`[${CONFIG.SCRIPT_NAME}] [ERROR] ${msg}`); }
};

/**
 * Tạo Mock Subscriber Object theo trạng thái
 * Dựa trên cấu trúc chính thức của RevenueCat
 */
function createMockSubscriber(status) {
  const now = new Date();
  const past = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const future = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();

  const baseSubscription = {
    expires_date: null,
    purchase_date: past,
    original_purchase_date: past,
    period_type: "normal",
    store: "app_store",
    is_sandbox: true,
    ownership_type: "PURCHASED",
    unsubscribe_detected_at: null,
    billing_issues_detected_at: null,
    grace_period_expires_date: null
  };

  const result = {
    request_date: now.toISOString(),
    request_date_ms: now.getTime(),
    subscriber: {
      entitlements: {},
      subscriptions: {},
      non_subscriptions: {},
      first_seen: past,
      original_app_user_id: "sandbox_test_user",
      other_purchases: {},
      management_url: null
    }
  };

  switch (status) {
    case "active":
      baseSubscription.expires_date = future;
      result.subscriber.subscriptions["com.example.premium.monthly"] = { ...baseSubscription };
      result.subscriber.entitlements["premium"] = {
        expires_date: future,
        product_identifier: "com.example.premium.monthly",
        purchase_date: past
      };
      break;

    case "expired":
      baseSubscription.expires_date = past;
      result.subscriber.subscriptions["com.example.premium.monthly"] = { ...baseSubscription };
      result.subscriber.entitlements["premium"] = {
        expires_date: past,
        product_identifier: "com.example.premium.monthly",
        purchase_date: past
      };
      break;

    case "canceled":
      baseSubscription.expires_date = future;
      baseSubscription.unsubscribe_detected_at = past;
      result.subscriber.subscriptions["com.example.premium.monthly"] = { ...baseSubscription };
      result.subscriber.entitlements["premium"] = {
        expires_date: future,
        product_identifier: "com.example.premium.monthly",
        purchase_date: past
      };
      break;

    case "none":
    default:
      // Không có subscription / entitlement
      break;
  }

  return result;
}

(function main() {
  let isDoneCalled = false;
  const safeDone = (payload) => {
    if (!isDoneCalled) {
      isDoneCalled = true;
      $done(payload);
    }
  };

  if (typeof $response === "undefined" || !$response) {
    Logger.error("Chỉ hỗ trợ http-response");
    safeDone({});
    return;
  }

  try {
    // Kiểm tra an toàn: chỉ xử lý khi path chứa sandbox_
    const url = $request.url || "";
    if (!url.includes("/subscribers/sandbox_")) {
      Logger.warn("Không phải endpoint sandbox. Giữ nguyên response.");
      safeDone({});
      return;
    }

    // Đọc trạng thái mong muốn từ query (ví dụ ?status=active)
    let status = "none";
    const match = url.match(/[?&]status=([a-z]+)/i);
    if (match) status = match[1].toLowerCase();

    const allowed = ["none", "active", "expired", "canceled"];
    if (!allowed.includes(status)) status = "none";

    Logger.info(`Mô phỏng trạng thái Sandbox: ${status}`);

    const mock = createMockSubscriber(status);

    safeDone({
      body: JSON.stringify(mock)
    });
  } catch (err) {
    Logger.error(`Lỗi: ${err.message}`);
    safeDone({}); // Trả về rỗng thay vì sửa response thật
  }
})();
