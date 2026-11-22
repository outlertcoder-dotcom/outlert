import { Button, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./layout";

/** One-paragraph transactional email with an optional button. */
export function SimpleEmail({
  title,
  paragraphs,
  cta,
}: {
  title: string;
  paragraphs: string[];
  cta?: { label: string; url: string };
}) {
  return (
    <EmailLayout preview={title}>
      <Text style={emailStyles.h1}>{title}</Text>
      {paragraphs.map((p, i) => (
        <Text key={i} style={emailStyles.p}>
          {p}
        </Text>
      ))}
      {cta ? (
        <Button href={cta.url} style={emailStyles.button}>
          {cta.label}
        </Button>
      ) : null}
    </EmailLayout>
  );
}
