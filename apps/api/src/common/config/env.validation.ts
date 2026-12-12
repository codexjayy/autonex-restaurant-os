export interface EnvConfig {
  NODE_ENV: string;
  DEPLOYMENT_TOPOLOGY: 'single-instance' | 'multi-instance';
  API_INSTANCE_COUNT: number;
  API_PORT: number;
  CORS_ORIGIN: string;
  APP_URL: string;
  MENU_APP_URL?: string;
  COOKIE_DOMAIN?: string;
  COOKIE_SAME_SITE?: 'lax' | 'none' | 'strict';
  DATABASE_URL: string;
  DATABASE_ADMIN_URL: string;
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
  JWT_ACCESS_TTL: string;
  JWT_REFRESH_TTL_DAYS: number;
  REDIS_URL: string;
  REDIS_ENABLED: boolean;
  SKIP_REDIS_CONNECT: boolean;
  QR_SIGNING_SECRET: string;
  RATE_LIMIT_TTL_SEC: number;
  RATE_LIMIT_MAX_REQ: number;
  S3_STORAGE_DRIVER: 'local' | 's3';
  S3_ENDPOINT?: string;
  S3_REGION: string;
  S3_BUCKET: string;
  S3_ACCESS_KEY_ID?: string;
  S3_SECRET_ACCESS_KEY?: string;
  CDN_BASE_URL: string;
  LOCAL_UPLOAD_DIR: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  RAZORPAY_MOCK_MODE: boolean;
  PAYMENT_RECONCILE_STALE_MINUTES: number;
}

export function validateEnv(raw: Record<string, unknown>): EnvConfig {
  const nodeEnv = String(raw.NODE_ENV ?? 'development')
    .trim()
    .toLowerCase();
  const isTest = nodeEnv === 'test';
  const rawTopology = String(raw.DEPLOYMENT_TOPOLOGY ?? 'single-instance')
    .trim()
    .toLowerCase();
  const instanceCount = Math.max(1, Number(raw.API_INSTANCE_COUNT ?? 1) || 1);
  if (rawTopology !== 'single-instance' && rawTopology !== 'multi-instance') {
    throw new Error("DEPLOYMENT_TOPOLOGY must be 'single-instance' or 'multi-instance'");
  }
  const topology: 'single-instance' | 'multi-instance' =
    rawTopology === 'multi-instance' || instanceCount > 1 ? 'multi-instance' : 'single-instance';

  const requiredString = (key: string, testFallback?: string): string => {
    const val = raw[key];
    if (typeof val === 'string' && val.trim().length > 0) return val.trim();
    if (isTest && testFallback) return testFallback;
    throw new Error(`Missing required environment variable: ${key}`);
  };

  const optionalString = (key: string): string | undefined => {
    const val = raw[key];
    return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
  };

  const dbUrl = requiredString(
    'DATABASE_URL',
    'postgresql://autonex_app:autonex_app_pass@localhost:5432/autonex?schema=public',
  );
  const adminDbUrl =
    optionalString('DATABASE_ADMIN_URL') || optionalString('DATABASE_MIGRATION_URL') || dbUrl;

  const storageDriver = raw.S3_STORAGE_DRIVER === 's3' ? 's3' : 'local';
  const s3AccessKeyId = optionalString('S3_ACCESS_KEY_ID');
  const s3SecretAccessKey = optionalString('S3_SECRET_ACCESS_KEY');

  if (storageDriver === 's3' && !isTest && (!s3AccessKeyId || !s3SecretAccessKey)) {
    throw new Error(
      'S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are required when S3_STORAGE_DRIVER=s3',
    );
  }

  const jwtAccessSecret = requiredString(
    'JWT_ACCESS_SECRET',
    'test_access_secret_min_32_characters_long_001',
  );
  const jwtRefreshSecret = requiredString(
    'JWT_REFRESH_SECRET',
    'test_refresh_secret_min_32_characters_long_002',
  );
  const qrSigningSecret = requiredString(
    'QR_SIGNING_SECRET',
    'test_qr_signing_secret_min_32_characters_long_003',
  );

  if (nodeEnv === 'production') {
    if (jwtAccessSecret.startsWith('dev_only_') || jwtAccessSecret.length < 32) {
      throw new Error(
        'JWT_ACCESS_SECRET must be a secure production key (min 32 characters, cannot use dev placeholder)',
      );
    }
    if (jwtRefreshSecret.startsWith('dev_only_') || jwtRefreshSecret.length < 32) {
      throw new Error(
        'JWT_REFRESH_SECRET must be a secure production key (min 32 characters, cannot use dev placeholder)',
      );
    }
    if (qrSigningSecret.startsWith('dev_only_') || qrSigningSecret.length < 32) {
      throw new Error(
        'QR_SIGNING_SECRET must be a secure production key (min 32 characters, cannot use dev placeholder)',
      );
    }
    if (
      jwtAccessSecret === jwtRefreshSecret ||
      jwtAccessSecret === qrSigningSecret ||
      jwtRefreshSecret === qrSigningSecret
    ) {
      throw new Error(
        'Production JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, and QR_SIGNING_SECRET must be distinct values',
      );
    }
  }

  const razorpayKeyId = optionalString('RAZORPAY_KEY_ID');
  const razorpayKeySecret = optionalString('RAZORPAY_KEY_SECRET');
  const razorpayWebhookSecret =
    optionalString('RAZORPAY_WEBHOOK_SECRET') ||
    (isTest ? 'test_razorpay_webhook_secret_32_chars_min' : undefined);
  const rawRazorpayMockMode =
    String(raw.RAZORPAY_MOCK_MODE ?? '')
      .trim()
      .toLowerCase() === 'true';

  if (nodeEnv === 'production') {
    if (rawRazorpayMockMode) {
      throw new Error('RAZORPAY_MOCK_MODE cannot be enabled when NODE_ENV=production');
    }
    if (!razorpayKeyId || !razorpayKeySecret || !razorpayWebhookSecret) {
      throw new Error(
        'RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET are required when NODE_ENV=production',
      );
    }
    if (
      razorpayWebhookSecret.startsWith('dev_only_') ||
      razorpayKeySecret === 'mock_razorpay_key_secret_for_dev_tests' ||
      razorpayKeyId.startsWith('rzp_test_autonex_mock')
    ) {
      throw new Error(
        'Production Razorpay configuration cannot use dev_only_ or mock placeholder credentials',
      );
    }
  }

  const redisUrl = optionalString('REDIS_URL') ?? 'redis://127.0.0.1:6379';
  const redisEnabled =
    raw.REDIS_ENABLED === 'true' ||
    (!isTest && raw.REDIS_ENABLED !== 'false' && raw.SKIP_REDIS_CONNECT !== 'true');
  const skipRedisConnect = raw.SKIP_REDIS_CONNECT === 'true' || isTest;

  if (nodeEnv === 'production' && topology === 'multi-instance') {
    if (!redisEnabled || skipRedisConnect || !optionalString('REDIS_URL')) {
      throw new Error(
        'Multi-instance production deployment requires Redis (set REDIS_ENABLED=true, SKIP_REDIS_CONNECT=false, and an explicit REDIS_URL).',
      );
    }
  }

  return {
    NODE_ENV: nodeEnv,
    DEPLOYMENT_TOPOLOGY: topology,
    API_INSTANCE_COUNT: instanceCount,
    API_PORT: Number(raw.API_PORT ?? 4000),
    CORS_ORIGIN: String(raw.CORS_ORIGIN ?? 'http://localhost:3000'),
    APP_URL: String(raw.APP_URL ?? 'http://localhost:3000').replace(/\/+$/, ''),
    MENU_APP_URL: optionalString('MENU_APP_URL')?.replace(/\/+$/, ''),
    COOKIE_DOMAIN: optionalString('COOKIE_DOMAIN'),
    COOKIE_SAME_SITE: optionalString('COOKIE_SAME_SITE') as 'lax' | 'none' | 'strict' | undefined,
    DATABASE_URL: dbUrl,
    DATABASE_ADMIN_URL: adminDbUrl,
    JWT_ACCESS_SECRET: jwtAccessSecret,
    JWT_REFRESH_SECRET: jwtRefreshSecret,
    JWT_ACCESS_TTL: String(raw.JWT_ACCESS_TTL ?? '15m'),
    JWT_REFRESH_TTL_DAYS: Number(raw.JWT_REFRESH_TTL_DAYS ?? 7),
    REDIS_URL: redisUrl,
    REDIS_ENABLED: redisEnabled,
    SKIP_REDIS_CONNECT: skipRedisConnect,
    QR_SIGNING_SECRET: qrSigningSecret,
    RATE_LIMIT_TTL_SEC: Number(raw.RATE_LIMIT_TTL_SEC ?? 60),
    RATE_LIMIT_MAX_REQ: Number(raw.RATE_LIMIT_MAX_REQ ?? 60),
    S3_STORAGE_DRIVER: storageDriver,
    S3_ENDPOINT: optionalString('S3_ENDPOINT'),
    S3_REGION: String(raw.S3_REGION ?? 'ap-south-1'),
    S3_BUCKET: String(raw.S3_BUCKET ?? 'autonex-media'),
    S3_ACCESS_KEY_ID: s3AccessKeyId,
    S3_SECRET_ACCESS_KEY: s3SecretAccessKey,
    CDN_BASE_URL: String(raw.CDN_BASE_URL ?? 'http://localhost:4000/uploads').replace(/\/+$/, ''),
    LOCAL_UPLOAD_DIR: String(raw.LOCAL_UPLOAD_DIR ?? './uploads'),
    RAZORPAY_KEY_ID: razorpayKeyId,
    RAZORPAY_KEY_SECRET: razorpayKeySecret,
    RAZORPAY_WEBHOOK_SECRET: razorpayWebhookSecret,
    RAZORPAY_MOCK_MODE: nodeEnv !== 'production' && rawRazorpayMockMode,
    PAYMENT_RECONCILE_STALE_MINUTES: Number(raw.PAYMENT_RECONCILE_STALE_MINUTES ?? 2),
  };
}
