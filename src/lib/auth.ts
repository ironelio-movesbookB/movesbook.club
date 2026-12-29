import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';

const CAKEPHP_SECURITY_SALT =
  process.env.CAKEPHP_SECURITY_SALT || 'DYhG93b0qyJfIxfs2guVoUubWwvniR2G0Fqwerty';

// JWT Secret (use environment variable or fallback)
const getJwtSecret = (): string => {
  return process.env.JWT_SECRET || 'movesbook-nextjs-jwt-secret-key-2024';
};

// Hash password using bcrypt for new users
export const hashPassword = async (password: string): Promise<string> => {
  return await bcrypt.hash(password, 12);
};

// Hash password using SHA1 (for compatibility with old movesbook.net)
export const hashPasswordSHA1 = (password: string): string => {
  return crypto.createHash('sha1').update(password).digest('hex');
};

// CakePHP 2 SimplePasswordHasher: Security::hash($password, null, true)
export const hashPasswordCakePHP = (password: string): string => {
  return crypto.createHash('sha1').update(CAKEPHP_SECURITY_SALT + password).digest('hex');
};

// Verify password - supports both SHA1 (old) and bcrypt (new)
export const verifyPassword = async (password: string, hashedPassword: string): Promise<boolean> => {
  if (/^[a-f0-9]+$/i.test(hashedPassword)) {
    const sha1Hash = hashPasswordSHA1(password);
    if (hashedPassword.length === 40) {
      const cakePhpHash = hashPasswordCakePHP(password);
      const md5Hash = crypto.createHash('md5').update(password).digest('hex');
      const sha1OfMd5 = crypto.createHash('sha1').update(md5Hash).digest('hex');
      const md5OfSha1 = crypto.createHash('md5').update(sha1Hash).digest('hex');
      const sha1OfSha1 = crypto.createHash('sha1').update(sha1Hash).digest('hex');
      return [cakePhpHash, sha1Hash, sha1OfMd5, md5OfSha1, sha1OfSha1].includes(hashedPassword);
    }
    if (hashedPassword.length === 32) {
      const md5Hash = crypto.createHash('md5').update(password).digest('hex');
      return md5Hash === hashedPassword;
    }
  }
  
  try {
    return await bcrypt.compare(password, hashedPassword);
  } catch (error) {
    return false;
  }
};

// Generate JWT token
export const generateToken = (
  userId: string,
  email: string,
  username: string,
  userType: string,
  extra?: Record<string, unknown>,
): string => {
  const payload = {
    userId,
    email,
    username,
    userType,
    ...extra,
    iat: Math.floor(Date.now() / 1000),
  };
  
  const secret = getJwtSecret();
  
  return jwt.sign(payload, secret, {
    algorithm: 'HS256',
    expiresIn: '7d'
  });
};

// Verify JWT token
export const verifyToken = (token: string): any => {
  const secret = getJwtSecret();
  
  try {
    return jwt.verify(token, secret, {
      algorithms: ['HS256']
    });
  } catch (error) {
    console.error('Token verification failed:', error);
    return null;
  }
};

const CHAT_INVITE_PURPOSE = 'chat-invite';

/** Who invites: a club (its staff and members) or a person (`inviterId`, any Movesbook user). */
export type ChatInviteClaims =
  | { inviteeId: string; clubId: string }
  | { inviteeId: string; inviterId: string };

/**
 * Token for the "Send invite to chat" email link. It carries `inviteeId`, never `userId`,
 * so API routes that accept login tokens reject it.
 */
export const signChatInviteToken = (claims: ChatInviteClaims): string =>
  jwt.sign({ ...claims, purpose: CHAT_INVITE_PURPOSE }, getJwtSecret(), {
    algorithm: 'HS256',
    expiresIn: '14d',
  });

export const verifyChatInviteToken = (token: string): ChatInviteClaims | null => {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    if (typeof decoded === 'string' || decoded.purpose !== CHAT_INVITE_PURPOSE) return null;
    const { inviteeId, clubId, inviterId } = decoded;
    if (typeof inviteeId !== 'string') return null;
    if (typeof clubId === 'string') return { inviteeId, clubId };
    if (typeof inviterId === 'string') return { inviteeId, inviterId };
    return null;
  } catch {
    return null;
  }
};

// Alternative: Export as default object
const auth = {
  hashPassword,
  hashPasswordSHA1,
  hashPasswordCakePHP,
  verifyPassword,
  generateToken,
  verifyToken
};
export default auth;
