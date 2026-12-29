import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/ResetPasswordForm";

export const metadata: Metadata = {
  title: "Reset password · ART Workout Organiser",
  referrer: "no-referrer", // the URL carries a one-time token
};

export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
