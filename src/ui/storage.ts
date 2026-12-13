// localStorage 래퍼. 사파리 프라이빗 모드 등에서 실패해도 게임은 계속 돌아가야 한다.
const PREFIX = 'ed:';

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw) as T;
    return fallback !== null && typeof fallback === 'object' ? { ...fallback, ...parsed } : parsed;
  } catch {
    return fallback;
  }
}

export function save<T>(key: string, value: T): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // 저장 실패는 무시 (용량 초과, 비활성화 등)
  }
}
