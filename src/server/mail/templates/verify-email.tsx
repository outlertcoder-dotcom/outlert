import { Button, Text } from "@react-email/components";
import { siteConfig } from "@/config/site";
import { EmailLayout, emailStyles } from "./layout";

export function VerifyEmail({ name, url }: { name: string; url: string }) {
  return (
    <EmailLayout preview={`Confirm your email for ${siteConfig.name}`}>
      <Text style={emailStyles.h1}>Confirm your email</Text>
      <Text style={emailStyles.p}>
        Hi {name}, tap the button below to confirm your email address and finish setting up your account.
      </Text>
      <Button href={url} style={emailStyles.button}>
        Confirm email
      </Button>
      <Text style={emailStyles.muted}>
        This link expires in 1 hour. If the button doesn&apos;t work, paste this link into your browser: {url}
      </Text>
    </EmailLayout>
  );
}

export const verifyEmailText = (name: string, url: string) =>
  `Hi ${name},\n\nConfirm your email for ${siteConfig.name}:\n${url}\n\nThis link expires in 1 hour.`;
