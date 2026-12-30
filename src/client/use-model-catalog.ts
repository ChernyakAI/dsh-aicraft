/**
 * FILE: plugin/src/client/use-model-catalog.ts
 * DESCRIPTION: Connect a mounted catalog consumer to the catalog model
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { ModelCatalogModel, type ModelCatalogPorts } from './logic/model-catalog.ts'

/** Own the catalog model for the mounted dialog or process editor.*/
export function useModelCatalog(modelCatalog: ModelCatalogPorts['modelCatalog']) {
  const [model] = useState(() => new ModelCatalogModel({ modelCatalog }))
  const snapshot = useSyncExternalStore(model.subscribe, model.getSnapshot)
  useEffect(() => {
    void model.start()
    return () => model.dispose()
  }, [model])
  return snapshot
}
