"use client";
import { Background, Handle, Position, ReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { motion } from "motion/react";
import { BadgeCheck, Bell, CalendarClock, CalendarX2, CopyX, MessageSquare, ShieldCheck, UserCheck, Users } from "lucide-react";
import { useMemo } from "react";
import type { Run, Step, WfNode, Workflow } from "@/engine/types";
import { StepBadge } from "./status";
import { cn } from "@/lib/utils";

const ICONS: Record<WfNode["type"], React.ReactNode> = {
  "trigger.before_appointment": <CalendarClock />,
  "trigger.booking_cancelled": <CalendarX2 />,
  "check.booking_active": <ShieldCheck />,
  "check.sms_consent": <UserCheck />,
  "check.not_already_sent": <CopyX />,
  "find.waitlist_matches": <Users />,
  "action.send_sms": <MessageSquare />,
  "verify.delivery": <BadgeCheck />,
  "action.notify_owner": <Bell />,
};

const KIND_LABEL: Record<string, string> = { trigger: "When", check: "Check", find: "Find", action: "Do", verify: "Verify" };

type NodeData = { node: WfNode; step?: Step; index: number };

function FlowNode({ data }: NodeProps<Node<NodeData>>) {
  const { node, step, index } = data;
  const kind = node.type.split(".")[0];
  const active = step && ["running", "retrying", "attempted"].includes(step.status);
  const detail = [node.hours ? `${node.hours}h before` : null, node.template ? `template: ${node.template}` : null, node.max ? `max ${node.max}` : null].filter(Boolean).join(" · ");
  return (
    <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.06, duration: 0.25 }}
      className={cn("w-[300px] rounded-lg border bg-card px-3 py-2.5 transition-[border-color,box-shadow] duration-300",
        kind === "trigger" && "border-primary/40",
        active && "border-primary shadow-[0_0_0_3px] shadow-primary/20",
        step?.status === "failed" && "border-destructive/60",
        step && ["passed", "verified", "accepted"].includes(step.status) && "border-success/40")}>
      <Handle type="target" position={Position.Top} />
      <div className="flex items-center gap-2.5">
        <span className={cn("grid size-7 shrink-0 place-items-center rounded-md bg-secondary text-muted-foreground [&>svg]:size-3.5", kind === "trigger" && "bg-primary/15 text-primary")}>{ICONS[node.type]}</span>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{KIND_LABEL[kind]}{detail && <span className="normal-case tracking-normal"> · {detail}</span>}</div>
          <div className="truncate text-sm font-medium">{node.label}</div>
        </div>
        {step && step.status !== "pending" && <StepBadge status={step.status} />}
      </div>
      {step?.detail && <div className="mt-1.5 line-clamp-2 text-[11px] text-muted-foreground">{step.detail}</div>}
      <Handle type="source" position={Position.Bottom} />
    </motion.div>
  );
}

const nodeTypes = { flow: FlowNode };

/** Read-only workflow view. Node states mirror the latest run, so the canvas animates while a run executes. */
export function FlowCanvas({ workflow, run, height = 600 }: { workflow: Workflow; run?: Run; height?: number }) {
  const { nodes, edges } = useMemo(() => {
    const stepFor = (id: string) => run?.steps.find((s) => s.nodeId === id);
    const nodes: Node<NodeData>[] = workflow.nodes.map((n, i) => ({ id: n.id, type: "flow", position: { x: 0, y: i * 104 }, data: { node: n, step: stepFor(n.id), index: i }, draggable: false }));
    const edges: Edge[] = workflow.nodes.slice(1).map((n, i) => {
      const cur = stepFor(n.id);
      return { id: `e${i}`, source: workflow.nodes[i].id, target: n.id, animated: !!cur && cur.status !== "pending" && cur.status !== "skipped" };
    });
    return { nodes, edges };
  }, [workflow, run]);

  return (
    <div style={{ height }}>
      <ReactFlow key={workflow.id} nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
        proOptions={{ hideAttribution: true }} nodesConnectable={false} nodesDraggable={false} panOnScroll zoomOnScroll={false} style={{ background: "transparent" }}>
        <Background gap={20} size={1} color="oklch(1 0 0 / 6%)" />
      </ReactFlow>
    </div>
  );
}
