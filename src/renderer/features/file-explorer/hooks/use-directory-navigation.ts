import { FILE_TYPE } from '@shared/constants/index.js'
import { type FileInfo } from '@shared/types/index.js'
import {
  parentDirectoryOf,
  useDirectoryNavigationCommand,
} from './use-directory-navigation-command.js'

export const useDirectoryNavigation = (
  sessionId: string,
  currentPath: string,
  onNavigateComplete?: () => void,
) => {
  const { navigate } = useDirectoryNavigationCommand()

  const handleNavigate = async (path: string) => {
    const pending = navigate(sessionId, path)
    onNavigateComplete?.()
    await pending
  }

  const handleDoubleClick = (file: FileInfo) => {
    if (file.type === FILE_TYPE.DIRECTORY) {
      void handleNavigate(file.absolutePath)
    }
  }

  const handleParentDirectory = () => {
    const parent = parentDirectoryOf(currentPath)
    if (parent === null) return
    void handleNavigate(parent)
  }

  return {
    handleNavigate,
    handleDoubleClick,
    handleParentDirectory,
  }
}

export default useDirectoryNavigation
