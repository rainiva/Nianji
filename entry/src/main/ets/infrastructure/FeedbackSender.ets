import { http } from '@kit.NetworkKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

/** 念迹唯一的联网地址（ADR-031）。只发 POST，不跟随其他网址。 */
const FEEDBACK_ENDPOINT: string = 'https://feedback.ibooks.cc/v1/feedback';
const CONNECT_TIMEOUT_MS: number = 15000;
const READ_TIMEOUT_MS: number = 60000;

// 只供设备界面测试调用（测试与应用同进程）：设置后不建请求，直接得到这个状态码，测试不会把反馈发到开发者邮箱。
let localStatus: number | null = null;

export function answerFeedbackLocally(status: number | null): void {
  localStatus = status;
}

/** 返回服务器的 HTTP 状态码；请求没有到达服务器（没网、超时、证书错误）时返回 null，由页面提示检查网络。 */
export async function sendFeedback(body: string): Promise<number | null> {
  if (localStatus !== null) return localStatus;
  const request = http.createHttp();
  try {
    const response = await request.request(FEEDBACK_ENDPOINT, {
      method: http.RequestMethod.POST,
      header: { 'Content-Type': 'application/json; charset=utf-8' },
      extraData: body,
      expectDataType: http.HttpDataType.STRING,
      connectTimeout: CONNECT_TIMEOUT_MS,
      readTimeout: READ_TIMEOUT_MS,
    });
    return response.responseCode;
  } catch (error) {
    hilog.warn(0x0000, 'Nianji', 'feedback not delivered: %{public}s', (error as Error).message);
    return null;
  } finally {
    request.destroy();
  }
}
