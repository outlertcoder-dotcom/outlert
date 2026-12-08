import { Body, Container, Head, Hr, Html, Preview, Section, Text } from "@react-email/components";
import type { ReactNode } from "react";
import { siteConfig } from "@/config/site";

/** Shared email shell: light, accessible, brand colours inline (email clients ignore CSS vars). */
export function EmailLayout({ preview, children }: { preview: string; children: ReactNode }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: "#f7fafd", fontFamily: "Helvetica, Arial, sans-serif", margin: 0 }}>
        <Container
          style={{
            maxWidth: 520,
            margin: "32px auto",
            backgroundColor: "#ffffff",
            borderRadius: 12,
            border: "1px solid #dce6f0",
          }}
        >
          <Section style={{ padding: "24px 32px 0" }}>
            <Text style={{ fontSize: 20, fontWeight: 700, color: "#0f766e", margin: 0 }}>{siteConfig.name}</Text>
          </Section>
          <Section style={{ padding: "8px 32px 24px" }}>{children}</Section>
          <Hr style={{ borderColor: "#dce6f0", margin: 0 }} />
          <Section style={{ padding: "16px 32px 24px" }}>
            <Text style={{ fontSize: 12, color: "#5b6b82", margin: 0 }}>
              You received this email because of activity on your {siteConfig.name} account. If this wasn&apos;t you,
              you can ignore it.
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export const emailStyles = {
  h1: { fontSize: 22, fontWeight: 700, color: "#0f1b2d", margin: "16px 0 8px" },
  p: { fontSize: 15, lineHeight: "24px", color: "#0f1b2d", margin: "0 0 16px" },
  muted: { fontSize: 13, lineHeight: "20px", color: "#5b6b82", margin: "16px 0 0" },
  button: {
    backgroundColor: "#0f766e",
    color: "#ffffff",
    borderRadius: 10,
    padding: "12px 20px",
    fontSize: 15,
    fontWeight: 600,
    textDecoration: "none",
    display: "inline-block",
  },
} as const;
