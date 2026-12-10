import type { Request, Response } from "express";
import { getRepositoryGraph } from "../services/graph/graph.service.js";
import {
  getLatestCompletedAnalysis,
  getRepositoryFileContent,
  getRepositoryOverview,
  getRepositoryTree,
  importRepository,
  listRepositories,
  listRepositoryAnalyses,
  listRepositoryFiles,
} from "../services/repository.service.js";
import {
  analysisHistoryQuerySchema,
  fileContentQuerySchema,
  graphQuerySchema,
  importRepositorySchema,
  listFilesQuerySchema,
  listRepositoriesQuerySchema,
  repositoryIdParamsSchema,
  treeQuerySchema,
} from "../validators/repository.validator.js";
import { HttpError } from "../utils/http-error.js";

function currentUserId(res: Response): string {
  const userId = res.locals.auth?.userId;
  if (!userId) {
    throw new HttpError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
  }
  return userId;
}

// Handles the import of a repository based on the provided URL. It validates the input, invokes the import service, and returns the result including repository details, analysis, and tree structure.
export async function importRepositoryHandler(req: Request, res: Response): Promise<void> {
  const input = importRepositorySchema.parse(req.body);
  const result = await importRepository(currentUserId(res), input.url);

  res.status(201).json({
    success: true,
    data: {
      repository: result.repository,
      analysis: result.analysis,
      tree: result.tree,
      reusedRepository: result.reusedRepository,
    },
  });
}


// Handles the listing of repositories based on query parameters. It validates the input, invokes the listing service, and returns the result including repository details and metadata.
export async function listRepositoriesHandler(req: Request, res: Response): Promise<void> {
  const query = listRepositoriesQuerySchema.parse(req.query);
  const result = await listRepositories(currentUserId(res), query);

  res.status(200).json({
    success: true,
    data: result.repositories,
    meta: result.meta,
  });
}



// Handles the retrieval of repository overview information based on the repository ID. It validates the input, invokes the overview service, and returns the result including repository details and metadata.
export async function getRepositoryOverviewHandler(req: Request, res: Response): Promise<void> {
  const { id } = repositoryIdParamsSchema.parse(req.params);
  const overview = await getRepositoryOverview(currentUserId(res), id);

  res.status(200).json({ success: true, data: overview });
}




// Handles the retrieval of the repository tree structure based on the repository ID and query parameters. It validates the input, invokes the tree service, and returns the result including tree nodes and metadata.
export async function getRepositoryTreeHandler(req: Request, res: Response): Promise<void> {
  const { id } = repositoryIdParamsSchema.parse(req.params);
  const query = treeQuerySchema.parse(req.query);
  const result = await getRepositoryTree(currentUserId(res), id, query);

  res.status(200).json({ success: true, data: result });
}




// Handles the listing of files in a repository based on the repository ID and query parameters. It validates the input, invokes the file listing service, and returns the result including file details and metadata.
export async function listRepositoryFilesHandler(req: Request, res: Response): Promise<void> {
  const { id } = repositoryIdParamsSchema.parse(req.params);
  const query = listFilesQuerySchema.parse(req.query);
  const result = await listRepositoryFiles(currentUserId(res), id, query);

  res.status(200).json({
    success: true,
    data: result.files,
    meta: {
      ...result.meta,
      repository: result.repository,
      analysisId: result.analysisId,
    },
  });
}




// Handles the retrieval of file content from a repository based on the repository ID and query parameters. It validates the input, invokes the file content service, and returns the result including the file content.
export async function getRepositoryFileContentHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = repositoryIdParamsSchema.parse(req.params);
  const query = fileContentQuerySchema.parse(req.query);
  const result = await getRepositoryFileContent(currentUserId(res), id, query);

  res.status(200).json({ success: true, data: result });
}





// Handles the retrieval of the repository dependency graph for the selected
// analysis. The graph is built from parsed file contents and cached by version.
export async function getRepositoryGraphHandler(req: Request, res: Response): Promise<void> {
  const { id } = repositoryIdParamsSchema.parse(req.params);
  const query = graphQuerySchema.parse(req.query);
  const result = await getRepositoryGraph(currentUserId(res), id, query);

  res.status(200).json({ success: true, data: result });
}




// Handles the listing of analyses for a repository based on the repository ID and query parameters. It validates the input, invokes the analysis listing service, and returns the result including analysis details and metadata.
export async function listRepositoryAnalysesHandler(req: Request, res: Response): Promise<void> {
  const { id } = repositoryIdParamsSchema.parse(req.params);
  const query = analysisHistoryQuerySchema.parse(req.query);
  const result = await listRepositoryAnalyses(currentUserId(res), id, query);

  res.status(200).json({
    success: true,
    data: result.analyses,
    meta: {
      ...result.meta,
      repository: result.repository,
    },
  });
}



// Handles the retrieval of the latest completed analysis for a repository based on the repository ID. It validates the input, invokes the analysis service, and returns the result including analysis details.a
export async function getLatestCompletedAnalysisHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = repositoryIdParamsSchema.parse(req.params);
  const result = await getLatestCompletedAnalysis(currentUserId(res), id);

  res.status(200).json({ success: true, data: result });
}
