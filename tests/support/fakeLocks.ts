/** Web Locks shared by several pretend tabs: request and query, no waiting queues. */
export function createFakeLocks() {
  const held: Array<{ name: string }> = [];
  return {
    async request(name: string, callback: () => Promise<unknown>): Promise<unknown> {
      const lock = { name };
      held.push(lock);
      try {
        return await callback();
      } finally {
        held.splice(held.indexOf(lock), 1);
      }
    },
    async query() {
      return { held: held.map((lock) => ({ ...lock })) };
    },
    names: () => held.map((lock) => lock.name),
  };
}
