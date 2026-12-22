import React from "react";
import ProductionPhaseTabs from "@/app/components/production/ProductionPhaseTabs";

export default async function ProductionLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <div className="flex flex-col min-h-0 w-full">
      <ProductionPhaseTabs productionId={id} />
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}
