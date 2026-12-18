import React from 'react';
import { ExternalLink, ShieldCheck, Workflow, GitPullRequest, Cloud, BookOpen, Bot, CalendarClock } from 'lucide-react';
import { ProjectStatusView } from './ProjectStatusView';

const repo = 'https://github.com/izrl613/agape-sovereign';
const cards = [
  { title: 'GitHub Issues', detail: 'Live issue status, blockers and ownership.', href: repo + '/issues', icon: GitPullRequest },
  { title: 'GitHub Projects', detail: 'Project boards and historical work planning.', href: 'https://github.com/users/izrl613/projects', icon: Workflow },
  { title: 'Milestones', detail: 'Repository milestone tracking and delivery checkpoints.', href: repo + '/milestones', icon: CalendarClock },
  { title: 'Pull Requests', detail: 'Code changes, reviews and merge history.', href: repo + '/pulls', icon: GitPullRequest },
  { title: 'Jira · KAN', detail: 'Agape Sovereign engineering work items.', href: 'https://agape-sovereign.atlassian.net/jira/software/projects/KAN/boards', icon: Workflow },
  { title: 'Linear · AGA', detail: 'Initiatives, project milestones and issues.', href: 'https://linear.app/agape-sovereign/team/AGA/all', icon: Workflow },
  { title: 'Notion', detail: 'Implementation status, architecture and compliance evidence.', href: 'https://www.notion.so/', icon: BookOpen },
  { title: 'Google Cloud', detail: 'Firebase, Cloud Build, Cloud Run, IAM and observability.', href: 'https://console.cloud.google.com/home/dashboard?project=agape-sovereign', icon: Cloud },
];

const ToolCard: React.FC<typeof cards[number]> = ({ title, detail, href, icon: Icon }) => {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer"
      className="group rounded-xl border border-[#00D4FF]/20 bg-[#060D1F]/80 p-4 transition hover:border-[#00D4FF]/60 hover:bg-[#0B1730]">
      <div className="flex items-center justify-between gap-3">
        <Icon className="h-5 w-5 text-[#00D4FF]" />
        <ExternalLink className="h-3.5 w-3.5 text-[#7B9BB5] group-hover:text-[#00D4FF]" />
      </div>
      <h3 className="mt-3 font-orbitron text-xs font-bold tracking-wide text-[#F8FAFC]">{title}</h3>
      <p className="mt-1 text-xs leading-relaxed text-[#8DA8C0]">{detail}</p>
    </a>
  );
};

export function EngineeringCenterView() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-16">
      <header className="rounded-2xl border border-[#00D4FF]/25 bg-gradient-to-br from-[#0B1730] to-[#060D1F] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="font-mono-tech text-[10px] tracking-[0.2em] text-[#FF7A18]">AGAPE SOVEREIGN · ENGINEERING OPERATIONS</div>
            <h1 className="mt-2 font-orbitron text-xl font-black tracking-wide text-[#00D4FF]">PROJECT CONTROL CENTER</h1>
            <p className="mt-2 max-w-2xl text-sm text-[#A9BDD0]">
              A connected command surface for GitHub, Jira, Linear, Notion and Google Cloud. Live repository issue data is shown below; external systems open in their authenticated workspaces.
            </p>
          </div>
          <div className="rounded-xl border border-[#00D4FF]/20 bg-[#061020] px-4 py-3">
            <div className="font-mono-tech text-[10px] text-[#7B9BB5]">REPORTING BASELINE</div>
            <div className="mt-1 font-orbitron text-sm font-bold text-[#F8FAFC]">15 DEC 2025</div>
            <div className="mt-1 text-[10px] text-[#7B9BB5]">Actual source timestamps preserved</div>
          </div>
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => <ToolCard key={card.title} {...card} />)}
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#00D4FF]" />
          <h2 className="font-orbitron text-sm font-bold tracking-wide text-[#F8FAFC]">LIVE GITHUB ISSUE TELEMETRY</h2>
        </div>
        <ProjectStatusView />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-xl border border-[#00D4FF]/20 bg-[#060D1F]/80 p-5">
          <div className="flex items-center gap-2 text-[#00D4FF]"><Bot className="h-5 w-5" /><h2 className="font-orbitron text-xs font-bold">DEVIN-STYLE AUTONOMOUS ENGINEERING</h2></div>
          <p className="mt-3 text-xs leading-relaxed text-[#A9BDD0]">
            The repository records Devin-style autonomous task automation. A real Devin execution requires the Devin GitHub app connection, repository indexing and authorized organization credentials. This dashboard does not claim that a Devin session ran unless its session evidence is connected.
          </p>
          <a className="mt-3 inline-flex items-center gap-1 text-xs text-[#00D4FF] underline" href="https://app.devin.ai/" target="_blank" rel="noopener noreferrer">Open Devin <ExternalLink className="h-3 w-3" /></a>
        </article>
        <article className="rounded-xl border border-[#00D4FF]/20 bg-[#060D1F]/80 p-5">
          <div className="flex items-center gap-2 text-[#00D4FF]"><ShieldCheck className="h-5 w-5" /><h2 className="font-orbitron text-xs font-bold">CODERABBIT REVIEW GATE</h2></div>
          <p className="mt-3 text-xs leading-relaxed text-[#A9BDD0]">
            Repository review policy is versioned in .coderabbit.yaml. Hosted PR review requires the CodeRabbit GitHub App to be installed and enabled for this repository. AI review comments remain advisory; CI security and test gates remain authoritative.
          </p>
          <a className="mt-3 inline-flex items-center gap-1 text-xs text-[#00D4FF] underline" href="https://app.coderabbit.ai/" target="_blank" rel="noopener noreferrer">Open CodeRabbit <ExternalLink className="h-3 w-3" /></a>
        </article>
      </section>
      <p className="text-[11px] leading-relaxed text-[#7B9BB5]">
        Integration status is not inferred from a link. Each provider must be authenticated and its sync evidence verified before records are marked synchronized. No customer identity payloads belong in these project-management systems.
      </p>
    </div>
  );
}
