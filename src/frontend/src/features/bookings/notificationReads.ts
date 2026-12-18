// Preview-only state, isolated per signed-in identity and reset on a full app reload.
export class NotificationReads {
  private readByUser = new Map<string, Set<string>>();
  private listeners = new Set<() => void>();
  private revision = 0;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  getSnapshot = () => this.revision;
  isRead(user: string, id: string) { return this.readByUser.get(user)?.has(id) ?? false; }
  mark(user: string, ids: string[]) {
    const known = this.readByUser.get(user) ?? new Set<string>();
    const before = known.size;
    ids.forEach(id => known.add(id));
    this.readByUser.set(user, known);
    if (known.size !== before) {
      this.revision++;
      for (const listener of this.listeners) listener();
    }
  }
}
export const notificationReads = new NotificationReads();
