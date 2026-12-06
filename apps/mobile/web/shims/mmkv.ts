/** Web preview stand-in for react-native-mmkv: same calls, backed by localStorage. */
export function createMMKV({ id }: { id: string }) {
  const k = (key: string) => `${id}:${key}`;
  return {
    getString: (key: string) => localStorage.getItem(k(key)) ?? undefined,
    set: (key: string, v: string) => localStorage.setItem(k(key), v),
    remove: (key: string) => localStorage.removeItem(k(key)),
  };
}
