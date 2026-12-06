// file: src/seeders/admin.seeder.ts

import { ROLES, SYSTEM_DEFAULT_ADMIN } from "@/constants/app.constants";
import { env } from "@/env";
import { logger } from "@/middlewares/pino-logger";
import { User } from "@/modules/user/user.model";
import { hashPassword } from "@/utils/password.utils";
import { ReferralUtil } from "@/utils/referral.utils";

/** Minimum number of non-whitespace characters for ADMIN_BOOTSTRAP_PASSWORD. */
export const ADMIN_BOOTSTRAP_PASSWORD_MIN_LENGTH = 16;

/**
 * Ensures the system administrator account exists without shipping or logging
 * credentials.
 *
 * - An existing administrator is never modified, apart from the historical
 *   referral-code backfill. Its password is never read, replaced or logged.
 * - A missing administrator is created only from an explicitly configured,
 *   one-time ADMIN_BOOTSTRAP_PASSWORD. Without it, nothing is created.
 * - A weak bootstrap password fails startup instead of creating a weak account.
 */
export class AdminSeeder {
  static async run(): Promise<void> {
    try {
      logger.info("Starting admin seeder...");
      const existingAdmin = await User.findOne({
        email: SYSTEM_DEFAULT_ADMIN.email,
        role: ROLES.ADMIN,
      });

      if (existingAdmin) {
        logger.info("Admin user already exists. Skipping seeder.");

        // Ensure admin has referral code
        if (!existingAdmin.referralCode) {
          const referralCode = ReferralUtil.generateReferralCode(ROLES.ADMIN);
          existingAdmin.referralCode = referralCode;
          await existingAdmin.save();

          logger.info(
            { referralCode, referralLink: existingAdmin.referralLink },
            "Admin referral code generated",
          );
        }

        if (env.ADMIN_BOOTSTRAP_PASSWORD) {
          logger.warn(
            "ADMIN_BOOTSTRAP_PASSWORD is set but the administrator already exists; it was ignored. Remove it from the environment.",
          );
        }

        return;
      }

      const bootstrapPassword = env.ADMIN_BOOTSTRAP_PASSWORD;
      if (!bootstrapPassword) {
        logger.warn(
          "No administrator account exists and ADMIN_BOOTSTRAP_PASSWORD is not configured; no administrator was created.",
        );
        return;
      }

      if (bootstrapPassword.trim().length < ADMIN_BOOTSTRAP_PASSWORD_MIN_LENGTH) {
        throw new Error(
          `ADMIN_BOOTSTRAP_PASSWORD must contain at least ${ADMIN_BOOTSTRAP_PASSWORD_MIN_LENGTH} non-whitespace characters`,
        );
      }

      const conflictingUser = await User.findOne({
        email: SYSTEM_DEFAULT_ADMIN.email,
      });
      if (conflictingUser) {
        logger.warn(
          { role: conflictingUser.role },
          "The system administrator email belongs to a non-admin account; no administrator was created.",
        );
        return;
      }

      const referralCode = ReferralUtil.generateReferralCode(ROLES.ADMIN);
      const adminUser = new User({
        email: SYSTEM_DEFAULT_ADMIN.email,
        password: await hashPassword(bootstrapPassword),
        fullName: SYSTEM_DEFAULT_ADMIN.fullName,
        role: ROLES.ADMIN,
        referralCode,
        emailVerified: true,
        accountStatus: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await adminUser.save();

      logger.info(
        {
          userId: adminUser._id?.toString(),
          role: ROLES.ADMIN,
          referralCode,
        },
        "Administrator created from ADMIN_BOOTSTRAP_PASSWORD. Sign in, change the password, then remove ADMIN_BOOTSTRAP_PASSWORD.",
      );
    }
    catch (error) {
      logger.error(
        { message: error instanceof Error ? error.message : "Unknown error" },
        "Error running admin seeder",
      );
      throw error;
    }
  }
}
