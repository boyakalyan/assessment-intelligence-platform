import { DbAdapter } from '../config/database';
import { UserRepo } from '../repositories/userRepo';
import { generateUuid, hashPassword, verifyPassword } from '../utils/crypto';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../utils/errors';
import { signToken } from '../utils/jwt';

export class AuthService {
  private userRepo: UserRepo;

  constructor(db: DbAdapter) {
    this.userRepo = new UserRepo(db);
  }

  async login(email: string, password: string) {
    const user = await this.userRepo.findByEmail(email);
    if (!user || !verifyPassword(password, user.password_hash)) {
      throw new UnauthorizedError('Invalid email or password');
    }
    if (!user.is_active) {
      throw new ForbiddenError('Account is deactivated. Contact an administrator.');
    }

    const token = signToken({
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    };
  }

  async registerCandidate(input: { email: string; name: string; password: string }) {
    const existing = await this.userRepo.findByEmail(input.email);
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const user = await this.userRepo.create({
      id: generateUuid(),
      email: input.email,
      name: input.name,
      role: 'candidate',
      password_hash: hashPassword(input.password),
    });

    const token = signToken({
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    };
  }
}
