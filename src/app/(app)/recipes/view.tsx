"use client";
import Link from "next/link";
import { motion } from "motion/react";
import { Check } from "lucide-react";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/app/page-header";
import { act, useData } from "@/components/app/live";
import { NODE_CATALOG } from "@/engine/catalog";
import { RECIPES } from "@/engine/recipes";

export default function Recipes() {
  const data = useData();
  const live = RECIPES.filter((r) => r.live);
  const soon = RECIPES.filter((r) => !r.live);
  return (
    <div>
      <PageHeader title="Recipes" description="Ready-made automations for salons. Turning one on adds it to Automations, where you can pause or copy it." />
      <div className="mb-8 grid grid-cols-2 gap-4">
        {live.map((r, i) => {
          const installed = data.workflows.some((w) => w.id === r.workflow.id);
          return (
            <motion.div key={r.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
              <Card className="h-full">
                <CardHeader>
                  <CardTitle>{r.name}</CardTitle>
                  <CardDescription>{r.tagline}</CardDescription>
                  <CardAction><Badge variant="outline" className="text-muted-foreground">{r.category}</Badge></CardAction>
                </CardHeader>
                <CardContent>
                  <ol className="space-y-1.5 text-sm">
                    {r.workflow.nodes.map((n, j) => (
                      <li key={n.id} className="flex gap-2.5">
                        <span className="w-4 text-right text-xs text-muted-foreground tabular">{j + 1}</span>
                        <span>{n.label}</span>
                        <span className="ml-auto text-xs text-muted-foreground">{NODE_CATALOG[n.type].title}</span>
                      </li>
                    ))}
                  </ol>
                </CardContent>
                <CardFooter className="justify-end">
                  {installed ? (
                    <Button variant="outline" size="sm" asChild><Link href="/automations"><Check className="text-success" />On · view</Link></Button>
                  ) : (
                    <Button size="sm" onClick={() => act({ action: "installRecipe", recipeId: r.id })}>Turn on</Button>
                  )}
                </CardFooter>
              </Card>
            </motion.div>
          );
        })}
      </div>
      <h2 className="mb-3 text-sm font-medium text-muted-foreground">Not built yet</h2>
      <div className="grid grid-cols-3 gap-3">
        {soon.map((r) => (
          <div key={r.id} className="rounded-lg border border-dashed p-4">
            <div className="text-sm font-medium">{r.name}</div>
            <div className="mt-1 text-xs text-muted-foreground">{r.tagline}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
