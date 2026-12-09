import type { Config } from '@netlify/functions'
import { error } from '../lib/http.ts'
import {
  handleListAdminUsers,
  handleStartImpersonation,
  handleStopImpersonation,
} from '../lib/admin.ts'
import {
  handleActivity,
  handleAdHoc,
  handleAddProgramSessions,
  handleAssignProgram,
  handleAssignSession,
  handleCreateMovement,
  handleCreateProgram,
  handleCopyTemplate,
  handleCreateTemplate,
  handleDeleteExercise,
  handleDeleteMovementDefaults,
  handleDeleteProgram,
  handleDeleteProgramSession,
  handleDeleteSession,
  handleDeleteTemplate,
  handleDevReset,
  handleExerciseHistory,
  handleExerciseHistoryBatch,
  handleGetOneRms,
  handleGetAssignedTrainer,
  handleGetMe,
  handleGetProgram,
  handleGetProgramInstance,
  handleGetProgramSession,
  handleGetSession,
  handleSessionResultHistory,
  handleGetTemplate,
  handleListPrograms,
  handleListProgramInstances,
  handleListSessions,
  handleListTemplates,
  handleLoggedMovements,
  handleLogSession,
  handleMaterializeSharedMovement,
  handleMovements,
  handleOnboarding,
  handleResetAccount,
  handlePastWorkouts,
  handleRenameMovement,
  handleReorderExercises,
  handleSaveMovementDefaults,
  handleTrainerClients,
  handleTrainerLookup,
  handleUpdateProfile,
  handleUpdateProgram,
  handleUpdateProgramSession,
  handleUpdateSession,
  handleUpdateTemplate,
  handleUpsertExercise,
  loadContext,
} from '../lib/handlers.ts'
import {
  handleAcceptLibraryShare,
  handleDismissLibraryShare,
  handleGetLibraryShare,
  handleListLibraryShares,
  handleShareProgram,
  handleShareTemplate,
} from '../lib/libraryShares.ts'

export default async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 })

  const url = new URL(req.url)
  const path = url.pathname.replace(/\/$/, '') || '/'

  try {
    if (path === '/api/trainers/lookup' && req.method === 'GET') {
      return await handleTrainerLookup(req)
    }
    if (path === '/api/movements' && req.method === 'GET') {
      const loaded = await loadContext(req)
      if (!loaded.ok) return loaded.response
      return await handleMovements(loaded.ctx, req)
    }
    if (path === '/api/movements' && req.method === 'POST') {
      const loaded = await loadContext(req)
      if (!loaded.ok) return loaded.response
      return await handleCreateMovement(loaded.ctx, req)
    }
    if (path === '/api/movements/materialize' && req.method === 'POST') {
      const loaded = await loadContext(req)
      if (!loaded.ok) return loaded.response
      return await handleMaterializeSharedMovement(loaded.ctx, req)
    }
    const movementDefaults = path.match(/^\/api\/movements\/([^/]+)\/defaults$/)
    if (movementDefaults) {
      const loaded = await loadContext(req)
      if (!loaded.ok) return loaded.response
      if (req.method === 'PUT') {
        return await handleSaveMovementDefaults(loaded.ctx, movementDefaults[1]!, req)
      }
      if (req.method === 'DELETE') {
        return await handleDeleteMovementDefaults(loaded.ctx, movementDefaults[1]!)
      }
    }
    const movementRename = path.match(/^\/api\/movements\/([^/]+)$/)
    if (movementRename && req.method === 'PUT') {
      const loaded = await loadContext(req)
      if (!loaded.ok) return loaded.response
      return await handleRenameMovement(loaded.ctx, movementRename[1]!, req)
    }

    const loaded = await loadContext(req)
    if (!loaded.ok) return loaded.response
    const { ctx } = loaded

    if (path === '/api/dev/reset' && req.method === 'POST') {
      return await handleDevReset(ctx)
    }

    if (path === '/api/me' && req.method === 'GET') return await handleGetMe(ctx)
    if (path === '/api/me' && req.method === 'PUT') return await handleUpdateProfile(ctx, req)
    if (path === '/api/admin/users' && req.method === 'GET') {
      return await handleListAdminUsers(ctx)
    }
    if (path === '/api/admin/impersonate' && req.method === 'POST') {
      return await handleStartImpersonation(ctx, req)
    }
    if (path === '/api/admin/impersonate' && req.method === 'DELETE') {
      return await handleStopImpersonation(ctx)
    }
    if (path === '/api/account/reset' && req.method === 'POST') {
      return await handleResetAccount(ctx, req)
    }
    if (path === '/api/trainer' && req.method === 'GET') {
      return await handleGetAssignedTrainer(ctx)
    }
    if (path === '/api/onboarding' && req.method === 'POST') {
      return await handleOnboarding(ctx, req)
    }

    if (path === '/api/templates' && req.method === 'GET') {
      return await handleListTemplates(ctx)
    }
    if (path === '/api/templates' && req.method === 'POST') {
      return await handleCreateTemplate(ctx, req)
    }

    const templateExerciseReorder = path.match(/^\/api\/templates\/([^/]+)\/exercises\/reorder$/)
    if (templateExerciseReorder && req.method === 'PUT') {
      return await handleReorderExercises(ctx, templateExerciseReorder[1]!, req)
    }

    const templateExercise = path.match(
      /^\/api\/templates\/([^/]+)\/exercises(?:\/([^/]+))?$/,
    )
    if (templateExercise) {
      const templateId = templateExercise[1]!
      const exerciseId = templateExercise[2]
      if (req.method === 'POST' && !exerciseId) {
        return await handleUpsertExercise(ctx, templateId, req)
      }
      if (req.method === 'PUT' && exerciseId) {
        return await handleUpsertExercise(ctx, templateId, req, exerciseId)
      }
      if (req.method === 'DELETE' && exerciseId) {
        return await handleDeleteExercise(ctx, templateId, exerciseId)
      }
    }

    const templateCopy = path.match(/^\/api\/templates\/([^/]+)\/copy$/)
    if (templateCopy && req.method === 'POST') {
      return await handleCopyTemplate(ctx, templateCopy[1]!)
    }
    const templateShare = path.match(/^\/api\/templates\/([^/]+)\/share$/)
    if (templateShare && req.method === 'POST') {
      return await handleShareTemplate(ctx, templateShare[1]!, req)
    }

    if (path === '/api/library-shares' && req.method === 'GET') {
      return await handleListLibraryShares(ctx, req)
    }
    const libraryShareAccept = path.match(/^\/api\/library-shares\/([^/]+)\/accept$/)
    if (libraryShareAccept && req.method === 'POST') {
      return await handleAcceptLibraryShare(ctx, libraryShareAccept[1]!)
    }
    const libraryShareMatch = path.match(/^\/api\/library-shares\/([^/]+)$/)
    if (libraryShareMatch) {
      const shareId = libraryShareMatch[1]!
      if (req.method === 'GET') return await handleGetLibraryShare(ctx, shareId)
      if (req.method === 'DELETE') return await handleDismissLibraryShare(ctx, shareId)
    }

    const templateMatch = path.match(/^\/api\/templates\/([^/]+)$/)
    if (templateMatch) {
      const id = templateMatch[1]!
      if (req.method === 'GET') return await handleGetTemplate(ctx, id)
      if (req.method === 'PUT') return await handleUpdateTemplate(ctx, id, req)
      if (req.method === 'DELETE') return await handleDeleteTemplate(ctx, id)
    }

    if (path === '/api/programs' && req.method === 'GET') {
      return await handleListPrograms(ctx)
    }
    if (path === '/api/programs' && req.method === 'POST') {
      return await handleCreateProgram(ctx, req)
    }
    if (path === '/api/program-instances' && req.method === 'GET') {
      return await handleListProgramInstances(ctx, req)
    }
    const programInstanceMatch = path.match(/^\/api\/program-instances\/([^/]+)$/)
    if (programInstanceMatch && req.method === 'GET') {
      return await handleGetProgramInstance(ctx, programInstanceMatch[1]!)
    }
    const programShare = path.match(/^\/api\/programs\/([^/]+)\/share$/)
    if (programShare && req.method === 'POST') {
      return await handleShareProgram(ctx, programShare[1]!, req)
    }
    const programAssign = path.match(/^\/api\/programs\/([^/]+)\/assign$/)
    if (programAssign && req.method === 'POST') {
      return await handleAssignProgram(ctx, programAssign[1]!, req)
    }
    const programSessionMatch = path.match(/^\/api\/programs\/([^/]+)\/sessions(?:\/([^/]+))?$/)
    if (programSessionMatch) {
      const programId = programSessionMatch[1]!
      const sessionId = programSessionMatch[2]
      if (req.method === 'POST' && !sessionId) {
        return await handleAddProgramSessions(ctx, programId, req)
      }
      if (sessionId && req.method === 'GET') {
        return await handleGetProgramSession(ctx, programId, sessionId)
      }
      if (sessionId && req.method === 'PUT') {
        return await handleUpdateProgramSession(ctx, programId, sessionId, req)
      }
      if (sessionId && req.method === 'DELETE') {
        return await handleDeleteProgramSession(ctx, programId, sessionId)
      }
    }
    const programMatch = path.match(/^\/api\/programs\/([^/]+)$/)
    if (programMatch) {
      const id = programMatch[1]!
      if (req.method === 'GET') return await handleGetProgram(ctx, id)
      if (req.method === 'PUT') return await handleUpdateProgram(ctx, id, req)
      if (req.method === 'DELETE') return await handleDeleteProgram(ctx, id)
    }

    if (path === '/api/clients' && req.method === 'GET') {
      return await handleTrainerClients(ctx)
    }
    if (path === '/api/sessions' && req.method === 'GET') {
      return await handleListSessions(ctx, req)
    }
    if (path === '/api/sessions' && req.method === 'POST') {
      return await handleAssignSession(ctx, req)
    }

    const sessionResultHistory = path.match(/^\/api\/sessions\/([^/]+)\/result-history$/)
    if (sessionResultHistory && req.method === 'GET') {
      return await handleSessionResultHistory(ctx, sessionResultHistory[1]!)
    }

    const sessionMatch = path.match(/^\/api\/sessions\/([^/]+)(?:\/(logs))?$/)
    if (sessionMatch) {
      const id = sessionMatch[1]!
      if (sessionMatch[2] === 'logs' && req.method === 'PUT') {
        return await handleLogSession(ctx, id, req)
      }
      if (req.method === 'GET') return await handleGetSession(ctx, id)
      if (req.method === 'PUT') return await handleUpdateSession(ctx, id, req)
      if (req.method === 'DELETE') return await handleDeleteSession(ctx, id)
    }

    if (path === '/api/ad-hoc') return await handleAdHoc(ctx, req)
    const adHocMatch = path.match(/^\/api\/ad-hoc\/([^/]+)$/)
    if (adHocMatch) return await handleAdHoc(ctx, req, adHocMatch[1])
    if (path === '/api/activity' && req.method === 'GET') {
      return await handleActivity(ctx, req)
    }
    if (path === '/api/exercise-history' && req.method === 'GET') {
      return await handleExerciseHistory(ctx, req)
    }
    if (path === '/api/exercise-history/batch' && req.method === 'GET') {
      return await handleExerciseHistoryBatch(ctx, req)
    }
    if (path === '/api/one-rms' && req.method === 'GET') {
      return await handleGetOneRms(ctx, req)
    }
    if (path === '/api/logged-movements' && req.method === 'GET') {
      return await handleLoggedMovements(ctx, req)
    }
    if (path === '/api/past-workouts' && req.method === 'GET') {
      return await handlePastWorkouts(ctx)
    }

    return error('Not found', 404)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Server error'
    console.error(err)
    return error(message, 500)
  }
}

export const config: Config = {
  path: '/api/*',
}
