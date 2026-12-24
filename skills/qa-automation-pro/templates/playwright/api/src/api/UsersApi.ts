import type { APIResponse } from '@playwright/test';
import type { NewUser } from '@data/builders/user.builder';
import { UserListSchema, UserSchema, type User } from '@schemas/user.schema';
import { BaseApi } from './BaseApi';

// TODO(adapt): real resource path, payload shape and status codes.
const USERS = 'users';

export class UsersApi extends BaseApi {
  private readonly createdIds = new Set<User['id']>();

  createRaw(payload: Partial<NewUser>): Promise<APIResponse> {
    return this.request.post(USERS, { data: payload });
  }

  async create(payload: NewUser): Promise<User> {
    const user = await this.expectSuccess(await this.createRaw(payload), 201, UserSchema);
    this.createdIds.add(user.id);
    return user;
  }

  getRaw(id: User['id']): Promise<APIResponse> {
    return this.request.get(`${USERS}/${id}`);
  }

  async get(id: User['id']): Promise<User> {
    return this.expectSuccess(await this.getRaw(id), 200, UserSchema);
  }

  listRaw(params?: Record<string, string | number>): Promise<APIResponse> {
    return this.request.get(USERS, { params });
  }

  async list(params?: Record<string, string | number>): Promise<User[]> {
    return this.expectSuccess(await this.listRaw(params), 200, UserListSchema);
  }

  deleteRaw(id: User['id']): Promise<APIResponse> {
    return this.request.delete(`${USERS}/${id}`);
  }

  /** Deletes everything this instance created. Called by the usersApi fixture teardown. */
  async deleteCreated(): Promise<void> {
    for (const id of this.createdIds) {
      const response = await this.deleteRaw(id);
      if (!response.ok() && response.status() !== 404) {
        console.warn(`Cleanup: could not delete user ${id} (status ${response.status()})`);
      }
    }
    this.createdIds.clear();
  }
}
