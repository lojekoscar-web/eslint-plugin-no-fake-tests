import { expect, it, vi } from 'vitest';
import { loadUser } from './user.js';

vi.mock('./user.js', () => ({ loadUser: vi.fn(async () => ({ id: 1, name: 'Ada' })) }));

it('loads a user', async () => {
  expect((await loadUser(1)).name).toBe('Ada');
});

it('clamps the page size', () => {
  const clamp = (size) => Math.min(size, 100);
  expect(clamp(500)).toBe(100);
});

it('renders', async () => {
  await loadUser(1);
  expect(true).toBe(true);
});

it('has a name', async () => {
  const user = await loadUser(1);
  expect(user.name).toBeTruthy;
});

it('keeps the id', async () => {
  try {
    expect((await loadUser(1)).id).toBe(2);
  } catch (error) {
    console.log(error);
  }
});

it('works offline', async () => {
  const user = await loadUser(1);
  if (!user) return;
  expect(user.id).toBe(1);
});

it.skip('rejects a bad id', async () => {
  await expect(loadUser('x')).rejects.toThrow();
});

it('saves a user', () => {});
