import type { Metadata } from "next";
import { LoginView } from "@/components/auth/login-view";

export const metadata: Metadata = {
  title: "Sign in · Repo Detective",
  description:
    "Sign in with GitHub to explore repository technology stacks, languages and structure.",
};

export default function LoginPage() {
  return <LoginView />;
}
