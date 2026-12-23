import type { Metadata } from "next";
import { Suspense } from "react";
import Logo from "@/app/components/Logo";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Log In" };

export default function AdminLoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-forest px-4 py-6 sm:py-10">
      <div className="w-full max-w-[clamp(24rem,21rem+5vw,32rem)] rounded-2xl border border-line bg-white p-[clamp(1.25rem,1rem+1.5vw,2.5rem)] shadow-xl">
        <div className="flex justify-center">
          <Logo stacked />
        </div>
        <h1 className="mt-4 text-center font-serif text-lg font-semibold">Admin Panel</h1>
        <p className="mx-auto mt-1 text-center text-sm text-muted">Log in to manage your shop.</p>
        <div className="mt-6">
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
