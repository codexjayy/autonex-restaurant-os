import Link from 'next/link';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@autonex/ui';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  LockKeyhole,
  QrCode,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';

export default function HomePage() {
  const pillars = [
    {
      title: 'Strict Tenant Isolation',
      description:
        'Database PostgreSQL Row-Level Security paired with application-layer Prisma isolation guarantees every restaurant only accesses its own records.',
      icon: LockKeyhole,
    },
    {
      title: 'Multi-Outlet Control',
      description:
        'Operate one café or ten outlets under a single restaurant account with independent GST, KDS language, and instant outlet switching.',
      icon: Store,
    },
    {
      title: 'Role-Based Access & Invites',
      description:
        'Granular Owner, Manager, Cashier, Waiter, and Kitchen permissions backed by Argon2id hashing and token-based staff invitations.',
      icon: Users,
    },
    {
      title: 'Built for Local Restaurants',
      description:
        '15–30 minute onboarding, Gujarati/Hindi KDS support, QR dining workflows, and resilient billing workflows built for daily service.',
      icon: QrCode,
    },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="sticky top-0 z-20 border-b border-border bg-card/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2">
            <BrandLogo
              variant="primary-horizontal"
              className="h-9 w-auto max-w-[170px] sm:max-w-[190px] object-contain dark:hidden"
              alt="ORDINO — Powered by AutoNex Technologies"
            />
            <BrandLogo
              variant="dark-background"
              className="hidden h-9 w-auto max-w-[170px] sm:max-w-[190px] object-contain dark:block"
              alt="ORDINO — Powered by AutoNex Technologies"
            />
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <Button variant="outline" size="sm" asChild>
              <Link href="/login">Sign In</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/register">Get Started</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
        {/* Hero Section */}
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-12 lg:items-center">
          {/* Left Column: Hero Copy & CTA */}
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3.5 py-1 text-xs font-medium text-primary">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Multi-Tenant SaaS Foundation for Indian Restaurants & Cafés</span>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-5xl lg:text-5xl lg:leading-tight">
              Simple, dependable restaurant operations in one cloud workspace.
            </h1>

            <p className="text-base leading-relaxed text-muted-foreground sm:text-lg">
              Replace paper KOTs and WhatsApp coordination with a secure platform built for 10–30
              table local restaurants, cafés, and thali houses — with multi-outlet control, RBAC
              team onboarding, and live kitchen & billing workflows.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button size="lg" asChild className="gap-2">
                <Link href="/register">
                  Register Your Restaurant
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button variant="outline" size="lg" asChild>
                <Link href="/login">Owner / Staff Sign In</Link>
              </Button>
              <Button variant="ghost" size="lg" asChild className="gap-2">
                <Link href="/dashboard">
                  <Building2 className="h-4 w-4" />
                  Open Workspace
                </Link>
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                15-Minute Restaurant Setup
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                QR Self-Ordering (Direct to KDS)
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Multi-Tenant PostgreSQL RLS
              </span>
            </div>
          </div>

          {/* Right Column: Platform Operational Card */}
          <div className="lg:col-span-5">
            <Card className="overflow-hidden border-border bg-card/60 shadow-lg backdrop-blur">
              <div className="border-b border-border bg-secondary/50 px-4 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                  </span>
                  <span className="text-xs font-semibold text-foreground">
                    Live Outlet Operations
                  </span>
                </div>
                <Badge variant="outline" className="text-[10px]">
                  Table 4 • Dining
                </Badge>
              </div>

              <CardContent className="p-5 space-y-4">
                <div className="rounded-lg border border-border bg-background p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5 text-foreground">
                      <QrCode className="h-3.5 w-3.5 text-primary" />
                      QR Customer Order
                    </span>
                    <span className="rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 px-2 py-0.5 text-[10px] font-bold">
                      Direct to KDS
                    </span>
                  </div>
                  <div className="space-y-1 text-xs text-muted-foreground">
                    <div className="flex justify-between">
                      <span>Paneer Tikka Masala × 1</span>
                      <span className="font-medium text-foreground">₹320</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Butter Naan × 3</span>
                      <span className="font-medium text-foreground">₹150</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-border bg-secondary/30 p-2.5">
                    <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">
                      Kitchen Status
                    </p>
                    <p className="mt-1 font-semibold text-foreground flex items-center gap-1">
                      <Clock className="h-3 w-3 text-amber-500" />
                      Preparing (8m)
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-secondary/30 p-2.5">
                    <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">
                      Consolidated Bill
                    </p>
                    <p className="mt-1 font-semibold text-foreground flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                      GST Compliant
                    </p>
                  </div>
                </div>

                <div className="rounded-lg bg-primary/5 border border-primary/15 p-3 flex items-center justify-between">
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-foreground">ORDINO Restaurant OS</p>
                    <p className="text-[11px] text-muted-foreground">
                      Every Order. Every Operation. One Platform.
                    </p>
                  </div>
                  <Badge className="bg-primary text-primary-foreground text-[10px]">Active</Badge>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* 4 Feature Pillars Grid */}
        <section className="mt-16 sm:mt-20">
          <div className="text-center max-w-2xl mx-auto mb-10 space-y-2">
            <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Core Architectural Pillars
            </h2>
            <p className="text-sm text-muted-foreground">
              Engineered for data sovereignty, continuous kitchen throughput, and multi-tenant
              reliability.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {pillars.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <Card
                  key={pillar.title}
                  className="flex flex-col border-border bg-card transition hover:border-primary/40 hover:shadow-sm"
                >
                  <CardHeader className="pb-3">
                    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Icon className="h-5 w-5" />
                    </div>
                    <CardTitle className="text-base font-bold">{pillar.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="flex-1 pt-0">
                    <CardDescription className="text-xs leading-relaxed text-muted-foreground">
                      {pillar.description}
                    </CardDescription>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-card/50 py-8 text-center text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6 lg:px-8">
          <p>
            © {new Date().getFullYear()} ORDINO — Powered by AutoNex Technologies. All rights
            reserved.
          </p>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="hover:underline">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:underline">
              Terms of Service
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
