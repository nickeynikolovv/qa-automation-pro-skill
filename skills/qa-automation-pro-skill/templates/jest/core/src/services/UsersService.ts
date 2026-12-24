import type { AxiosResponse } from 'axios';
import type { NewUser } from '@data/builders/user.builder';
import { UserListSchema, UserSchema, type User } from '@schemas/user.schema';
import { BaseService } from './BaseService';

// TODO(adapt): real resource path, payload shape and status codes.
const USERS = 'users';

export class UsersService extends BaseService {
  private readonly createdIds = new Set<User['id']>();

  createRaw(payload: Partial<NewUser>): Promise<AxiosResponse<unknown>> {
    return this.http.post<unknown>(USERS, payload);
  }

  async create(payload: NewUser): Promise<User> {
    const user = this.expectSuccess(await this.createRaw(payload), 201, UserSchema);
    this.createdIds.add(user.id);
    return user;
  }

  getRaw(id: User['id']): Promise<AxiosResponse<unknown>> {
    return this.http.get<unknown>(`${USERS}/${id}`);
  }

  async get(id: User['id']): Promise<User> {
    return this.expectSuccess(await this.getRaw(id), 200, UserSchema);
  }

  listRaw(params?: Record<string, string | number>): Promise<AxiosResponse<unknown>> {
    return this.http.get<unknown>(USERS, { params });
  }

  async list(params?: Record<string, string | number>): Promise<User[]> {
    return this.expectSuccess(await this.listRaw(params), 200, UserListSchema);
  }

  deleteRaw(id: User['id']): Promise<AxiosResponse<unknown>> {
    return this.http.delete<unknown>(`${USERS}/${id}`);
  }

  /** Deletes everything this instance created. Call it in afterAll. */
  async deleteCreated(): Promise<void> {
    for (const id of this.createdIds) {
      const response = await this.deleteRaw(id);
      if (response.status >= 300 && response.status !== 404) {
        console.warn(`Cleanup: could not delete user ${id} (status ${response.status})`);
      }
    }
    this.createdIds.clear();
  }
}
