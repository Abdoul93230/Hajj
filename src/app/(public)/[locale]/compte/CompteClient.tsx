"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { User, Lock, Mail, Eye, EyeOff } from "lucide-react";
import PhoneInput from "@/components/ui/PhoneInput";
import ForgotPassword from "./ForgotPassword";

type Tab = "login" | "register";

export default function CompteClient({
  referrer = null,
  startOnRegister = false,
}: {
  /** Apporteur qui recommande le visiteur (lien ?ref=CODE). */
  referrer?: { name: string; code: string } | null;
  startOnRegister?: boolean;
}) {
  const t = useTranslations("pilgrim");
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(startOnRegister ? "register" : "login");
  const [forgotMode, setForgotMode] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "", phone: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.email, password: form.password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? t("loginError"));
      } else {
        // pèlerin → portail ; autres rôles → accueil
        router.push(data.role === "PILGRIM" ? "/compte/mon-dossier" : "/");
        router.refresh();
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, ref: referrer?.code ?? undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? t("registerError"));
      } else {
        // Compte créé → connexion automatique puis redirection tout de suite
        // vers l'onglet Documents du portail (le pèlerin doit déposer ses
        // pièces : passeport, photo…). L'API register ne crée pas de session,
        // d'où ce login immédiat avec les identifiants saisis.
        const loginRes = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: form.email, password: form.password }),
        });
        const loginData = await loginRes.json().catch(() => ({}) as { role?: string });
        if (loginRes.ok && loginData.role === "PILGRIM") {
          setForm({ name: "", email: "", password: "", phone: "" });
          router.push("/compte/mes-documents");
          router.refresh();
        } else {
          // Fallback : retour à l'onglet connexion (l'adresse email est conservée)
          setError("");
          setTab("login");
          setForm({ name: "", email: form.email, password: "", phone: "" });
        }
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="py-16 bg-gray-50 min-h-[60vh]">
      <div className="max-w-md mx-auto px-4">
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-cream rounded-full flex items-center justify-center mx-auto mb-4">
            <User size={28} className="text-primary" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">{t("title")}</h1>
          {referrer && (
            <p className="inline-block mt-3 text-sm font-medium text-primary bg-primary/5 border border-primary/20 rounded-full px-4 py-1.5">
              {t("referredBy", { name: referrer.name })}
            </p>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="flex border-b border-gray-100">
            <button
              onClick={() => { setTab("login"); setError(""); }}
              className={`flex-1 py-3 text-sm font-semibold transition-colors ${
                tab === "login"
                  ? "text-primary border-b-2 border-primary"
                  : "text-gray-500 hover:text-gray-700"
              }`}
            >
              {t("login")}
            </button>
            <button
              onClick={() => { setTab("register"); setError(""); }}
              className={`flex-1 py-3 text-sm font-semibold transition-colors ${
                tab === "register"
                  ? "text-primary border-b-2 border-primary"
                  : "text-gray-500 hover:text-gray-700"
              }`}
            >
              {t("register")}
            </button>
          </div>

          {forgotMode ? (
            <ForgotPassword
              onBack={() => { setForgotMode(false); setTab("login"); }}
            />
          ) : (
            <div className="p-6">
              {error && (
                <div className="bg-amber-50 border border-amber-200 text-gold-dark text-sm rounded-lg px-4 py-2.5 mb-4">
                  {error}
                </div>
              )}

              {tab === "login" ? (
                <form onSubmit={handleLogin} className="space-y-4">
  <div>
    <label className="block text-sm font-medium text-gray-700 mb-1">{t("email")}</label>
    <div className="relative">
      <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
      <input
        required type="email" value={form.email}
        onChange={(e) => setForm({ ...form, email: e.target.value })}
        className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-light"
      />
    </div>
  </div>
  <div>
    <label className="block text-sm font-medium text-gray-700 mb-1">{t("password")}</label>
    <div className="relative">
      <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
      <input
        required type={showPwd ? "text" : "password"} value={form.password}
        onChange={(e) => setForm({ ...form, password: e.target.value })}
        className="w-full pl-9 pr-9 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-light"
      />
      <button type="button" onClick={() => setShowPwd(!showPwd)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
        {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  </div>
  <button
    type="submit" disabled={loading}
    className="w-full bg-primary text-white font-semibold py-2.5 rounded-lg hover:bg-primary transition-colors disabled:opacity-50"
  >
    {loading ? t("loggingIn") : t("login")}
  </button>

  <button
    type="button"
    onClick={() => { setForgotMode(true); setError(""); }}
    className="w-full text-center text-sm font-medium text-primary hover:underline"
  >
    {t("forgotPassword")}
  </button>
</form>
              ) : (
                <form onSubmit={handleRegister} className="space-y-4">
  <div>
    <label className="block text-sm font-medium text-gray-700 mb-1">{t("name")}</label>
    <div className="relative">
      <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
      <input
        required type="text" value={form.name}
        onChange={(e) => setForm({ ...form, name: e.target.value })}
        className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-light"
      />
    </div>
  </div>
  <div>
    <label className="block text-sm font-medium text-gray-700 mb-1">{t("email")}</label>
    <div className="relative">
      <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
      <input
        required type="email" value={form.email}
        onChange={(e) => setForm({ ...form, email: e.target.value })}
        className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-light"
      />
    </div>
  </div>
  <div>
    <label className="block text-sm font-medium text-gray-700 mb-1">
      {t("phone")}{" "}
      <span className="text-gray-400 font-normal">{t("phoneOptional")}</span>
    </label>
    <PhoneInput
      value={form.phone}
      onChange={(e164) => setForm({ ...form, phone: e164 })}
      className="w-full"
    />
    <p className="text-gray-400 text-xs mt-1">{t("phoneHint")}</p>
  </div>

  <div>
    <label className="block text-sm font-medium text-gray-700 mb-1">{t("password")}</label>
    <div className="relative">
      <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
      <input
        required type={showPwd ? "text" : "password"} value={form.password} minLength={6}
        onChange={(e) => setForm({ ...form, password: e.target.value })}
        className="w-full pl-9 pr-9 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-light"
      />
      <button type="button" onClick={() => setShowPwd(!showPwd)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
        {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  </div>
  <button
    type="submit" disabled={loading}
    className="w-full bg-primary text-white font-semibold py-2.5 rounded-lg hover:bg-primary transition-colors disabled:opacity-50"
  >
    {loading ? t("registering") : t("register")}
  </button>
</form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}