import { createServiceProxyFactory } from '../../../packages/runtime/src/index'

export interface LoginResponse {
  token: string
  userId: string
  username: string
  roles: string[]
}

export interface ILoginService {
  login(params: { username: string; password: string }): Promise<LoginResponse>
}

export const createLoginServiceProxy = createServiceProxyFactory<ILoginService>('login')
