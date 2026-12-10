"use client";

import { ArrowRight, Boxes, Database, Info, Layers, Server } from "lucide-react";
import { useMemo, useState } from "react";
import type { RepositoryOverview } from "@/lib/api/types";
import {
  dirname,
  findEntryPoints,
  type ExploreFile,
  type FolderCategory,
  type RepositoryIndex,
} from "@/lib/explore/analysis";
import { AiTaskCard } from "./ai-task-card";
import {
  badgeClass,
  evidenceNoteClass,
  panelClass,
  sectionHeadingClass,
  subtleButtonClass,
} from "./ui";

interface ArchitecturePanelProps {
  repositoryId: string;
  index: RepositoryIndex;
  overview: RepositoryOverview;
  onOpenFolder: (path: string) => void;
  onOpenFile: (path: string) => void;
  onOpenAiSettings?: () => void;
}

interface LayerDefinition {
  id: string;
  label: string;
  description: string;
  categories: FolderCategory[];
  icon: typeof Layers;
}

const LAYERS: LayerDefinition[] = [
  {
    id: "ui",
    label: "Client / UI",
    description: "Pages, views, components, hooks, and client state.",
    categories: ["frontend", "components", "hooks"],
    icon: Boxes,
  },
  {
    id: "api",
    label: "API / Routes",
    description: "Route declarations, controllers, and request middleware.",
    categories: ["routes", "controllers", "middleware"],
    icon: ArrowRight,
  },
  {
    id: "logic",
    label: "Services / Logic",
    description: "Domain services, shared utilities, and server-side logic.",
    categories: ["services", "utilities", "backend"],
    icon: Layers,
  },
  {
    id: "data",
    label: "Data / Persistence",
    description: "Database models, schemas, migrations, and data access.",
    categories: ["database"],
    icon: Database,
  },
  {
    id: "tests",
    label: "Tests",
    description: "Unit, integration, and end-to-end test code.",
    categories: ["tests"],
    icon: Server,
  },
  {
    id: "ops",
    label: "Config / Ops",
    description: "Build, CI, containers, deployment, and environment configuration.",
    categories: ["configuration"],
    icon: Server,
  },
  {
    id: "docs",
    label: "Docs / Assets",
    description: "Documentation, images, and static assets.",
    categories: ["documentation", "assets"],
    icon: Info,
  },
  {
    id: "other",
    label: "Other Modules",
    description: "Files whose responsibility is not clear from the folder layout.",
    categories: ["other"],
    icon: Boxes,
  },
];

function uniqueFiles(files: ExploreFile[]): ExploreFile[] {
  return Array.from(new Map(files.map((file) => [file.path, file])).values());
}

export function ArchitecturePanel({
  repositoryId,
  index,
  overview,
  onOpenFolder,
  onOpenFile,
  onOpenAiSettings,
}: ArchitecturePanelProps) {
  const [selectedLayerId, setSelectedLayerId] = useState("ui");

  const filesByCategory = useMemo(() => {
    const map = new Map<FolderCategory, ExploreFile[]>();

    for (const file of index.files) {
      const category = index.folderByPath.get(dirname(file.path))?.category ?? "other";
      const current = map.get(category) ?? [];
      current.push(file);
      map.set(category, current);
    }

    return map;
  }, [index]);

  const layers = useMemo(
    () =>
      LAYERS.map((definition) => {
        const files = uniqueFiles(
          definition.categories.flatMap((category) => filesByCategory.get(category) ?? []),
        );
        const folders = index.folders
          .filter(
            (folder) =>
              folder.path !== "" &&
              definition.categories.includes(folder.category) &&
              folder.files.length > 0,
          )
          .sort((left, right) => right.score - left.score)
          .slice(0, 8);

        return { ...definition, files, folders };
      }).filter((layer) => layer.files.length > 0),
    [filesByCategory, index.folders],
  );

  const selectedLayer =
    layers.find((layer) => layer.id === selectedLayerId) ?? layers[0] ?? null;

  const patterns = useMemo(() => {
    const values: string[] = [];
    const has = (category: FolderCategory) =>
      (filesByCategory.get(category)?.length ?? 0) > 0;
    const hasFolder = (pattern: RegExp) =>
      index.files.some((file) => pattern.test(file.path));

    if (hasFolder(/(?:^|\/)(?:src\/)?app\/(?:.*\/)?(?:page|layout|route)\.[jt]sx?$/i)) {
      values.push("Next.js App Router structure");
    }
    if (has("controllers") && (has("services") || has("database"))) {
      values.push("Layered / MVC-style separation");
    }
    if (
      (has("frontend") || has("components")) &&
      (has("backend") || has("routes") || has("controllers") || has("services"))
    ) {
      values.push("Frontend and backend split");
    }
    if (index.files.filter((file) => /(^|\/)package\.json$/i.test(file.path)).length > 1) {
      values.push("Multiple package manifests");
    }
    if (index.folders.some((folder) => /^(packages|apps|services)\//i.test(folder.path))) {
      values.push("Monorepo-style workspace folders");
    }
    if (index.files.some((file) => /(^|\/)Dockerfile$/i.test(file.path))) {
      values.push("Containerized deployment");
    }
    if (has("tests")) {
      values.push("Test suite present");
    }

    return values;
  }, [filesByCategory, index.files, index.folders]);

  const lifecycle = useMemo(() => {
    const entry = findEntryPoints(index, 1)[0];
    const route = filesByCategory.get("routes")?.[0] ?? filesByCategory.get("controllers")?.[0];
    const controller = filesByCategory.get("controllers")?.[0];
    const service = filesByCategory.get("services")?.[0];
    const data = filesByCategory.get("database")?.[0];
    const middleware = filesByCategory.get("middleware")?.[0];
    const steps: Array<{ label: string; detail: string; path?: string }> = [];

    if (entry) {
      steps.push({
        label: "Application entry",
        detail: "Startup file inferred from its filename.",
        path: entry.path,
      });
    }
    if (middleware) {
      steps.push({
        label: "Middleware",
        detail: "Request/response middleware detected by folder category.",
        path: middleware.path,
      });
    }
    if (route) {
      steps.push({
        label: "Route / handler",
        detail: "Route or controller file. Open it to confirm the exact method and path.",
        path: route.path,
      });
    }
    if (controller && controller.path !== route?.path) {
      steps.push({
        label: "Controller",
        detail: "Controller layer detected by folder category.",
        path: controller.path,
      });
    }
    if (service) {
      steps.push({
        label: "Service / domain logic",
        detail: "Service layer detected by folder category.",
        path: service.path,
      });
    }
    if (data) {
      steps.push({
        label: "Data access",
        detail: "Database, model, or schema file detected by folder category.",
        path: data.path,
      });
    }

    return steps;
  }, [filesByCategory, index]);

  const externalServices = useMemo(() => {
    const technologies = overview.technologies.filter(
      (technology) =>
        technology.category === "cloud" ||
        technology.category === "database" ||
        /auth|stripe|supabase|firebase|s3|redis|openai|openrouter|sentry|email|storage/i.test(
          technology.name,
        ),
    );
    const configFiles = index.files.filter((file) =>
      /(^|\/)(?:\.env(?:\.example|\.sample|\.template)?|docker-compose\.ya?ml)$/i.test(file.path),
    );

    return { technologies, configFiles };
  }, [index.files, overview.technologies]);

  const architecturePrompt = useMemo(() => {
    const layerFacts = layers.map(
      (layer) =>
        `${layer.label}: ${layer.files.length} files; folders: ${
          layer.folders.map((folder) => folder.path).join(", ") || "none"
        }`,
    );

    return [
      "Explain this repository's system architecture from the deterministic layer map below.",
      "Describe how the major parts fit together, the role and boundaries of each module, and the",
      "likely request lifecycle. Separate facts from inference, and say when a layer is not",
      "established. Do not invent files, endpoints, or database relationships.",
      "",
      `Repository: ${overview.fullName}`,
      `Detected patterns: ${patterns.join(", ") || "not established"}`,
      `Layer map:`,
      ...layerFacts,
      `Request lifecycle evidence: ${
        lifecycle.map((step) => `${step.label} (${step.path ?? "path unknown"})`).join(" -> ") ||
        "not established"
      }`,
    ].join("\n");
  }, [layers, lifecycle, overview.fullName, patterns]);

  const keyEvidence = useMemo(() => {
    const candidates = [
      ...lifecycle.map((step) => step.path).filter((path): path is string => Boolean(path)),
      index.files.find((file) => /schema\.prisma$|\.sql$/i.test(file.path))?.path,
    ].filter((path): path is string => Boolean(path));

    return Array.from(new Set(candidates)).slice(0, 3);
  }, [index.files, lifecycle]);

  return (
    <div className="space-y-5">
      <section className={`${panelClass} p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className={sectionHeadingClass}>System architecture</h3>
            <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-muted">
              Layers and module groups are inferred from folder categories and the stored tree.
              This is not an import graph; open the evidence files to confirm relationships.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {patterns.length === 0 ? (
              <span className={badgeClass}>pattern not established</span>
            ) : (
              patterns.map((pattern) => (
                <span key={pattern} className={badgeClass}>
                  {pattern}
                </span>
              ))
            )}
          </div>
        </div>

        {layers.length === 0 ? (
          <p className="mt-5 rounded-lg border border-dashed border-border p-4 text-sm text-muted">
            No layer evidence was found in the stored tree. Import the repository again or browse
            the raw folder tree.
          </p>
        ) : (
          <div className="scrollbar-thin mt-5 flex items-stretch gap-1.5 overflow-x-auto pb-2">
            {layers.map((layer, index) => {
              const Icon = layer.icon;
              const selected = selectedLayer?.id === layer.id;

              return (
                <div key={layer.id} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedLayerId(layer.id)}
                    className={`min-w-[148px] rounded-xl border px-3.5 py-3 text-left transition-all focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none ${
                      selected
                        ? "border-accent/60 bg-accent/[0.12] shadow-xs"
                        : "border-border/80 bg-background/80 hover:border-accent/40 hover:bg-background"
                    }`}
                  >
                    <span className="flex items-center gap-2 text-xs font-semibold text-foreground">
                      <Icon className="size-3.5 text-muted" aria-hidden="true" />
                      {layer.label}
                    </span>
                    <span className="mt-1.5 block text-xs text-muted tabular-nums">
                      {layer.files.length} files · {layer.folders.length} folders
                    </span>
                  </button>
                  {index < layers.length - 1 ? (
                    <ArrowRight className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                  ) : null}
                </div>
              );
            })}
          </div>
        )}

        {selectedLayer ? (
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-border/80 bg-background/50 p-4">
              <h4 className={sectionHeadingClass}>{selectedLayer.label}</h4>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                {selectedLayer.description}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <span className={badgeClass}>{selectedLayer.files.length} files</span>
                <span className={badgeClass}>{selectedLayer.folders.length} folders</span>
              </div>
              <ul className="mt-3 space-y-1">
                {selectedLayer.folders.map((folder) => (
                  <li key={folder.path}>
                    <button
                      type="button"
                      onClick={() => onOpenFolder(folder.path)}
                      className="w-full truncate rounded-md border border-border/80 px-2.5 py-1.5 text-left font-mono text-xs text-muted transition-colors hover:border-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                    >
                      {folder.path}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-border/80 bg-background/50 p-4">
              <h4 className={sectionHeadingClass}>Representative files</h4>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                Files classified into this layer. Open one to verify its actual responsibility.
              </p>
              <ul className="mt-3 space-y-1">
                {selectedLayer.files.slice(0, 18).map((file) => (
                  <li key={file.path}>
                    <button
                      type="button"
                      onClick={() => onOpenFile(file.path)}
                      className="w-full truncate rounded-md border border-transparent px-2.5 py-1.5 text-left font-mono text-xs text-muted transition-colors hover:border-border hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                    >
                      {file.path}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className={`${panelClass} p-5 sm:p-6`}>
          <h3 className={sectionHeadingClass}>Likely request lifecycle</h3>
          {lifecycle.length < 2 ? (
            <p className="mt-3 text-[13px] leading-relaxed text-muted">
              A multi-step request lifecycle cannot be established from the folder layout alone.
              Open a route or entry file to trace the real flow.
            </p>
          ) : (
            <ol className="mt-3.5 space-y-3">
              {lifecycle.map((step, stepIndex) => (
                <li key={`${step.label}-${step.path ?? stepIndex}`} className="flex gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-border bg-background text-xs font-medium text-muted">
                    {stepIndex + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-foreground">
                      {step.label}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                      {step.detail}
                    </span>
                    {step.path ? (
                      <button
                        type="button"
                        onClick={() => onOpenFile(step.path as string)}
                        className={`${subtleButtonClass} mt-1.5 font-mono`}
                      >
                        {step.path}
                      </button>
                    ) : null}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <p className={`mt-3 ${evidenceNoteClass}`}>
            Inferred from folder categories and filenames. Verify each hop in the File Explorer.
          </p>
        </section>

        <section className={`${panelClass} p-5 sm:p-6`}>
          <h3 className={sectionHeadingClass}>External services & configuration</h3>
          {externalServices.technologies.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {externalServices.technologies.map((technology) => (
                <span
                  key={`${technology.category}-${technology.name}`}
                  className={badgeClass}
                  title={
                    technology.evidence.length > 0
                      ? `Evidence: ${technology.evidence.join(", ")}`
                      : undefined
                  }
                >
                  {technology.name} · {technology.category}
                </span>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-xs leading-relaxed text-muted">
              No cloud, database, auth, or storage technology was detected. This does not prove the
              project has no external integrations.
            </p>
          )}

          <h4 className={`${sectionHeadingClass} mt-5`}>Configuration evidence</h4>
          {externalServices.configFiles.length === 0 ? (
            <p className="mt-2 text-xs text-muted">
              No environment or compose configuration file was found.
            </p>
          ) : (
            <ul className="mt-2 space-y-1">
              {externalServices.configFiles.map((file) => (
                <li key={file.path}>
                  <button
                    type="button"
                    onClick={() => onOpenFile(file.path)}
                    className="w-full truncate rounded-md border border-border/80 px-2.5 py-1.5 text-left font-mono text-xs text-muted transition-colors hover:border-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
                  >
                    {file.path}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className={`mt-3 ${evidenceNoteClass}`}>
            Configuration files are listed as evidence; secret values are never sent to the AI.
          </p>
        </section>
      </div>

      <AiTaskCard
        repositoryId={repositoryId}
        title="Architecture explanation"
        description="Turn the deterministic layer map into a readable architecture walkthrough. Unclear layers are labelled instead of invented."
        actionLabel="Explain architecture"
        prompt={architecturePrompt}
        filePaths={keyEvidence}
        onOpenAiSettings={onOpenAiSettings}
        disabled={layers.length === 0}
      />
    </div>
  );
}
