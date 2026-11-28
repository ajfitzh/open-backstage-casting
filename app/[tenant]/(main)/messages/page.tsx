import React from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { listThreadsForUserPg } from "@/app/lib/db/messaging-repo";
import MailboxClient from "@/app/components/messages/MailboxClient";

export const dynamic = "force-dynamic";

export default async function MailboxPage({
  params,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
}) {
  const resolved = await params;
  const tenant = resolved.tenant;
  const session = await auth();

  if (!session?.user?.email) {
    redirect(`/${tenant}/login`);
  }

  const bootstrap = await listThreadsForUserPg(tenant, session.user.email);

  if (!bootstrap) {
    return (
      <div className="p-8 max-w-2xl mx-auto">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-8 text-center">
          <h1 className="text-xl font-bold text-white mb-2">Mailbox Unavailable</h1>
          <p className="text-sm text-zinc-400">
            We couldn&apos;t locate your member profile in this organization yet. Please contact an administrator.
          </p>
        </div>
      </div>
    );
  }

  return (
    <MailboxClient
      tenant={tenant}
      initialContext={bootstrap.context}
      initialThreads={bootstrap.threads}
      initialUnreadCount={bootstrap.unreadCount}
    />
  );
}
