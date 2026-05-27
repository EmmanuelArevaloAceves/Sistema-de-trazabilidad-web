# Documentación de funciones del código

Esta documentación resume las funciones detectadas por módulo para contexto de producción.

## backend/src/db.js

- `query()` — Función auxiliar del módulo.



## backend/src/controllers/systemController.js

- `health()` — Función auxiliar del módulo.

- `verifyMasterKey()` — Función auxiliar del módulo.



## backend/src/controllers/productController.js

- `getProducts()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `getProductsSummaryController()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `getProduct()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `updateProduct()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `globalSearch()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `createProduct()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `createProductVariations()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `bulkStock()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `bulkPrice()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `bulkClearStock()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `addProductImages()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `deleteProductImage()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `updateVariation()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `importExcel()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `bulkImages()` — Productos, variaciones, imágenes, QR y acciones masivas.



## backend/src/controllers/movementController.js

- `getMovements()` — Historial de movimientos de inventario y sistema.



## backend/src/controllers/catalogController.js

- `listCatalogs()` — Catálogos, categorías y reglas de tallas.

- `createCatalogRow()` — Catálogos, categorías y reglas de tallas.

- `listCategorySizeRules()` — Catálogos, categorías y reglas de tallas.

- `createCategorySizeRule()` — Catálogos, categorías y reglas de tallas.

- `removeCategorySizeRule()` — Catálogos, categorías y reglas de tallas.

- `updateCatalogRow()` — Catálogos, categorías y reglas de tallas.

- `deleteCatalogRow()` — Catálogos, categorías y reglas de tallas.



## backend/src/controllers/userController.js

- `getUsers()` — Usuarios, permisos, sesiones y correos internos.

- `postUser()` — Usuarios, permisos, sesiones y correos internos.

- `patchUser()` — Usuarios, permisos, sesiones y correos internos.

- `putPermissions()` — Usuarios, permisos, sesiones y correos internos.

- `sendUserEmail()` — Usuarios, permisos, sesiones y correos internos.



## backend/src/controllers/dashboardController.js

- `analytics()` — Indicadores, métricas y resumen de operación.



## backend/src/controllers/factoryController.js

- `dashboard()` — Operación de fábrica, pedidos, materiales e inventario.

- `search()` — Operación de fábrica, pedidos, materiales e inventario.

- `seedDemo()` — Operación de fábrica, pedidos, materiales e inventario.

- `saveColor()` — Operación de fábrica, pedidos, materiales e inventario.

- `saveEva()` — Operación de fábrica, pedidos, materiales e inventario.

- `saveCap()` — Operación de fábrica, pedidos, materiales e inventario.

- `createOrder()` — Operación de fábrica, pedidos, materiales e inventario.

- `updateOrder()` — Operación de fábrica, pedidos, materiales e inventario.

- `finishOrder()` — Operación de fábrica, pedidos, materiales e inventario.

- `resendOrder()` — Operación de fábrica, pedidos, materiales e inventario.

- `lists()` — Operación de fábrica, pedidos, materiales e inventario.

- `catalogs()` — Operación de fábrica, pedidos, materiales e inventario.

- `saveThread()` — Operación de fábrica, pedidos, materiales e inventario.

- `inventory()` — Operación de fábrica, pedidos, materiales e inventario.

- `inventoryMove()` — Operación de fábrica, pedidos, materiales e inventario.

- `productSearch()` — Operación de fábrica, pedidos, materiales e inventario.

- `designInfo()` — Operación de fábrica, pedidos, materiales e inventario.

- `advancedMetrics()` — Operación de fábrica, pedidos, materiales e inventario.

- `productionMove()` — Operación de fábrica, pedidos, materiales e inventario.

- `posScanTrigger()` — Operación de fábrica, pedidos, materiales e inventario.

- `processInventory()` — Operación de fábrica, pedidos, materiales e inventario.

- `processInventorySave()` — Operación de fábrica, pedidos, materiales e inventario.



## backend/src/controllers/orderController.js

- `getOrders()` — Pedidos POS, estados, carrito e inventario.

- `postOrder()` — Pedidos POS, estados, carrito e inventario.

- `patchOrderStatus()` — Pedidos POS, estados, carrito e inventario.

- `scanSku()` — Pedidos POS, estados, carrito e inventario.



## backend/src/controllers/authController.js

- `postLogin()` — Autenticación, sesiones y recuperación de contraseña.

- `postValidate()` — Autenticación, sesiones y recuperación de contraseña.

- `postRequestReset()` — Autenticación, sesiones y recuperación de contraseña.

- `postResetPassword()` — Autenticación, sesiones y recuperación de contraseña.



## backend/src/controllers/shopifyController.js

- `getSchedules()` — Programación y preparación de sincronización con Shopify.

- `postSchedule()` — Programación y preparación de sincronización con Shopify.

- `runNow()` — Programación y preparación de sincronización con Shopify.

- `getRuns()` — Programación y preparación de sincronización con Shopify.

- `importOrderPreview()` — Programación y preparación de sincronización con Shopify.



## backend/src/services/productService.js

- `getProductsSummary()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `listProducts()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `getProductDetail()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `updateProductDetail()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `updateProductVariation()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `masterSearch()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `createProductWithVariations()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `addVariationsToProduct()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `addImagesToProduct()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `removeProductImage()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `bulkStockAction()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `bulkPriceAction()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `bulkClearStockByCategory()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `importProductsExcel()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `bulkAssignProductImages()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `buildProductWhere()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `validateSizesDoNotExist()` — Autenticación, sesiones y recuperación de contraseña.

- `validateGeneratedSkuRootsAreAvailable()` — Autenticación, sesiones y recuperación de contraseña.

- `findGeneratedSkuRootConflict()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `validateGeneratedBaseSkusAreAvailable()` — Autenticación, sesiones y recuperación de contraseña.

- `validateGeneratedFullSkusAreAvailable()` — Autenticación, sesiones y recuperación de contraseña.

- `findOne()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `getOrCreateCategory()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `getOrCreateSubcategory()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `getOrCreateSubsubcategory()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `getOrCreateSubsubsubcategory()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `getOrCreateColor()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `getOrCreateSizeTag()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `getOrCreateSize()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `getOrCreateSubSize()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `getDefaultVariationsForCategory()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `validateNoDuplicateVariationSizes()` — Autenticación, sesiones y recuperación de contraseña.

- `variationBaseSku()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `uniqueGeneratedBaseSkus()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `variationSkuRoot()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `uniqueGeneratedSkuRoots()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `getExcelImageColumns()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `unzipXlsxEntries()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `parseRelationshipsXml()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `extractEmbeddedImagesFromExcel()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `rowValue()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `cleanPrice()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `inferredSizeTag()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `normalizeProductNameForImage()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `parseMassImageName()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `normalize()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `lower()` — Productos, variaciones, imágenes, QR y acciones masivas.



## backend/src/services/setupService.js

- `ensureV13Tables()` — Función auxiliar del módulo.



## backend/src/services/movementService.js

- `logMovement()` — Historial de movimientos de inventario y sistema.

- `listMovements()` — Historial de movimientos de inventario y sistema.



## backend/src/services/catalogService.js

- `getCatalogs()` — Catálogos, categorías y reglas de tallas.

- `getCategorySizeRules()` — Catálogos, categorías y reglas de tallas.

- `saveCategorySizeRule()` — Catálogos, categorías y reglas de tallas.

- `deleteCategorySizeRule()` — Catálogos, categorías y reglas de tallas.



## backend/src/services/userService.js

- `listUsers()` — Usuarios, permisos, sesiones y correos internos.

- `createUser()` — Usuarios, permisos, sesiones y correos internos.

- `updateUser()` — Usuarios, permisos, sesiones y correos internos.

- `savePermissions()` — Usuarios, permisos, sesiones y correos internos.

- `registerEmailNotification()` — Usuarios, permisos, sesiones y correos internos.

- `sendEmailToUser()` — Usuarios, permisos, sesiones y correos internos.

- `notifyUsersForMovement()` — Usuarios, permisos, sesiones y correos internos.



## backend/src/services/dashboardService.js

- `getDashboardAnalytics()` — Indicadores, métricas y resumen de operación.

- `num()` — Indicadores, métricas y resumen de operación.

- `weekLabelExpr()` — Indicadores, métricas y resumen de operación.



## backend/src/services/factoryService.js

- `getFactoryOrderLists()` — Operación de fábrica, pedidos, materiales e inventario.

- `getFactoryCatalogs()` — Operación de fábrica, pedidos, materiales e inventario.

- `upsertFactoryThread()` — Operación de fábrica, pedidos, materiales e inventario.

- `getFactoryInventory()` — Operación de fábrica, pedidos, materiales e inventario.

- `addFactoryInventoryMovement()` — Operación de fábrica, pedidos, materiales e inventario.

- `getFactoryDashboard()` — Operación de fábrica, pedidos, materiales e inventario.

- `searchFactory()` — Operación de fábrica, pedidos, materiales e inventario.

- `upsertFactoryColor()` — Operación de fábrica, pedidos, materiales e inventario.

- `upsertFactoryEva()` — Operación de fábrica, pedidos, materiales e inventario.

- `upsertFactoryCap()` — Operación de fábrica, pedidos, materiales e inventario.

- `createFactoryOrder()` — Operación de fábrica, pedidos, materiales e inventario.

- `updateFactoryOrder()` — Operación de fábrica, pedidos, materiales e inventario.

- `finishFactoryOrder()` — Operación de fábrica, pedidos, materiales e inventario.

- `resendFactoryOrder()` — Operación de fábrica, pedidos, materiales e inventario.

- `seedFactoryDemo()` — Operación de fábrica, pedidos, materiales e inventario.

- `searchSourceProducts()` — Operación de fábrica, pedidos, materiales e inventario.

- `getDesignInfo()` — Operación de fábrica, pedidos, materiales e inventario.

- `getFactoryAdvancedMetrics()` — Operación de fábrica, pedidos, materiales e inventario.

- `addProductionProcess()` — Operación de fábrica, pedidos, materiales e inventario.

- `processPosScanTrigger()` — Operación de fábrica, pedidos, materiales e inventario.

- `getFactoryProcessInventory()` — Operación de fábrica, pedidos, materiales e inventario.

- `updateFactoryAreaStock()` — Operación de fábrica, pedidos, materiales e inventario.

- `ensureAreaStock()` — Operación de fábrica, pedidos, materiales e inventario.

- `syncCurrentQtyFromAreas()` — Operación de fábrica, pedidos, materiales e inventario.

- `moveAreaStock()` — Operación de fábrica, pedidos, materiales e inventario.

- `consumeItemStock()` — Operación de fábrica, pedidos, materiales e inventario.

- `findThreadId()` — Operación de fábrica, pedidos, materiales e inventario.

- `findEvaId()` — Operación de fábrica, pedidos, materiales e inventario.

- `consumeMaterialsForOrder()` — Operación de fábrica, pedidos, materiales e inventario.

- `moveCapToProcess()` — Operación de fábrica, pedidos, materiales e inventario.

- `moveCapProcessToFinished()` — Operación de fábrica, pedidos, materiales e inventario.

- `saveFactorySections()` — Operación de fábrica, pedidos, materiales e inventario.

- `getSectionsForOrders()` — Operación de fábrica, pedidos, materiales e inventario.

- `attachSections()` — Operación de fábrica, pedidos, materiales e inventario.

- `saveOrderSteps()` — Operación de fábrica, pedidos, materiales e inventario.

- `saveFileRows()` — Operación de fábrica, pedidos, materiales e inventario.

- `fileUrl()` — Operación de fábrica, pedidos, materiales e inventario.

- `fileFrom()` — Operación de fábrica, pedidos, materiales e inventario.

- `sectionFilesFrom()` — Operación de fábrica, pedidos, materiales e inventario.

- `applySectionFiles()` — Operación de fábrica, pedidos, materiales e inventario.

- `parseJsonMaybe()` — Operación de fábrica, pedidos, materiales e inventario.

- `makeSku()` — Operación de fábrica, pedidos, materiales e inventario.

- `calcSectionDerived()` — Operación de fábrica, pedidos, materiales e inventario.

- `hydrateOrderRow()` — Operación de fábrica, pedidos, materiales e inventario.

- `attach()` — Operación de fábrica, pedidos, materiales e inventario.

- `weekLabelExpr()` — Operación de fábrica, pedidos, materiales e inventario.

- `num()` — Operación de fábrica, pedidos, materiales e inventario.

- `up()` — Operación de fábrica, pedidos, materiales e inventario.

- `cap_id()` — Operación de fábrica, pedidos, materiales e inventario.

- `originalSections()` — Operación de fábrica, pedidos, materiales e inventario.

- `weekendRule()` — Operación de fábrica, pedidos, materiales e inventario.



## backend/src/services/orderService.js

- `listOrders()` — Pedidos POS, estados, carrito e inventario.

- `createOrder()` — Pedidos POS, estados, carrito e inventario.

- `updateOrderStatus()` — Pedidos POS, estados, carrito e inventario.

- `updateOrderDetails()` — Pedidos POS, estados, carrito e inventario.

- `scanSkuPayload()` — Pedidos POS, estados, carrito e inventario.

- `normalizeItems()` — Pedidos POS, estados, carrito e inventario.

- `normalizeSteps()` — Pedidos POS, estados, carrito e inventario.



## backend/src/services/authService.js

- `login()` — Autenticación, sesiones y recuperación de contraseña.

- `validateToken()` — Autenticación, sesiones y recuperación de contraseña.

- `requestPasswordReset()` — Autenticación, sesiones y recuperación de contraseña.

- `resetPassword()` — Autenticación, sesiones y recuperación de contraseña.

- `permissionsFor()` — Autenticación, sesiones y recuperación de contraseña.

- `rand()` — Autenticación, sesiones y recuperación de contraseña.

- `publicUser()` — Autenticación, sesiones y recuperación de contraseña.



## backend/src/services/shopifyService.js

- `listShopifySchedules()` — Programación y preparación de sincronización con Shopify.

- `saveShopifySchedule()` — Programación y preparación de sincronización con Shopify.

- `buildInventoryPayload()` — Programación y preparación de sincronización con Shopify.

- `registerShopifySyncRun()` — Programación y preparación de sincronización con Shopify.

- `listShopifyRuns()` — Programación y preparación de sincronización con Shopify.

- `registerShopifyOrderImport()` — Programación y preparación de sincronización con Shopify.

- `runDueShopifySchedules()` — Programación y preparación de sincronización con Shopify.

- `startShopifyScheduler()` — Programación y preparación de sincronización con Shopify.

- `normalizeTime()` — Programación y preparación de sincronización con Shopify.

- `isDue()` — Programación y preparación de sincronización con Shopify.



## backend/src/middleware/upload.js

- `ensureDir()` — Función auxiliar del módulo.

- `safeOriginalName()` — Función auxiliar del módulo.

- `uniqueOriginalFilename()` — Función auxiliar del módulo.

- `makeUploader()` — Función auxiliar del módulo.

- `base()` — Función auxiliar del módulo.

- `ext()` — Función auxiliar del módulo.



## backend/src/middleware/auth.js

- `requireAuth()` — Autenticación, sesiones y recuperación de contraseña.



## backend/src/utils/sku.js

- `slugify()` — Función auxiliar del módulo.

- `initialsFromName()` — Función auxiliar del módulo.

- `buildBaseSku()` — Función auxiliar del módulo.

- `buildVariationSku()` — Función auxiliar del módulo.

- `buildQrText()` — Función auxiliar del módulo.



## backend/src/utils/respond.js

- `ok()` — Función auxiliar del módulo.

- `fail()` — Función auxiliar del módulo.



## frontend/js/add-product.js

- `submit()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `loadData()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `boot()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `toast()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `img()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `v54EnhanceSelectVisual()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `v54RenderSelectHelper()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `v54EnhanceAllSelects()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `opt()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `find()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `subs()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `subsubs()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `groupedProducts()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `selectedColor()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `selectedTag()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `draftKey()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `existingSizeIdsForSelectedProduct()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `duplicateSizeMessage()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `allowedRulesForCategory()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `allowedSizesForCategory()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `allowedSubSizesForCategorySize()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `refreshAllowedSizes()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `previewColor()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `fillCatalogs()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `autoGenerateFromCategory()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `wireDependent()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `toggleMode()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `renderDrafts()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `addDraft()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `renderExistingVariations()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `catalogSafe()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `fallbackStatusClass()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `fallbackStatusPretty()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `safeImg()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `getText()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `meta()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `sync()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `positionPanel()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `renderOptions()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `open()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `enhance()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `c()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `b()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `rules()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `key()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `d()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `s()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `a()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `cls()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `pretty()` — Productos, variaciones, imágenes, QR y acciones masivas.



## frontend/js/fabrica.js

- `load()` — Operación de fábrica, pedidos, materiales e inventario.

- `toast()` — Operación de fábrica, pedidos, materiales e inventario.

- `opt()` — Operación de fábrica, pedidos, materiales e inventario.

- `openView()` — Operación de fábrica, pedidos, materiales e inventario.

- `renderLists()` — Operación de fábrica, pedidos, materiales e inventario.

- `fillSelects()` — Operación de fábrica, pedidos, materiales e inventario.

- `renderStats()` — Operación de fábrica, pedidos, materiales e inventario.

- `renderProducts()` — Operación de fábrica, pedidos, materiales e inventario.

- `rows()` — Operación de fábrica, pedidos, materiales e inventario.



## frontend/js/pedidos.js

- `load()` — Pedidos POS, estados, carrito e inventario.

- `toast()` — Pedidos POS, estados, carrito e inventario.

- `opt()` — Pedidos POS, estados, carrito e inventario.

- `openView()` — Pedidos POS, estados, carrito e inventario.

- `fill()` — Pedidos POS, estados, carrito e inventario.

- `stats()` — Pedidos POS, estados, carrito e inventario.

- `recent()` — Pedidos POS, estados, carrito e inventario.

- `orderAdmin()` — Pedidos POS, estados, carrito e inventario.

- `renderCart()` — Pedidos POS, estados, carrito e inventario.

- `renderSteps()` — Pedidos POS, estados, carrito e inventario.

- `html()` — Pedidos POS, estados, carrito e inventario.



## frontend/js/api.js

- `apiGet()` — Cliente HTTP y normalización de respuestas.

- `apiPost()` — Cliente HTTP y normalización de respuestas.

- `apiPatch()` — Cliente HTTP y normalización de respuestas.

- `apiDelete()` — Cliente HTTP y normalización de respuestas.

- `getUploadUrl()` — Cliente HTTP y normalización de respuestas.

- `parseResponse()` — Cliente HTTP y normalización de respuestas.

- `apiFetchWithFallback()` — Cliente HTTP y normalización de respuestas.

- `unique()` — Cliente HTTP y normalización de respuestas.

- `isFrontendDevServerBase()` — Cliente HTTP y normalización de respuestas.

- `authHeaders()` — Cliente HTTP y normalización de respuestas.



## frontend/js/product.js

- `load()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `toast()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `esc()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `normList()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `normalizeCatalogs()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `find()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `subs()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `subsubs()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `subsubsubs()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `catalogName()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `opt()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `selectedColor()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `previewColor()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `currentProductColor()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `allowedSizesForProduct()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `existingVariationSizeIds()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `refreshVariationSizes()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `setSelectValue()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `setSelects()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `productImageUrl()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `renderGallery()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `variationColorHex()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `renderVariations()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `render()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `catalogSafe()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `fallbackStatusClass()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `fallbackStatusPretty()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `safeImg()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `getText()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `meta()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `sync()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `positionPanel()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `renderOptions()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `open()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `enhance()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `first()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `rules()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `key()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `c()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `b()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `d()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `s()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `a()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `cls()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `pretty()` — Productos, variaciones, imágenes, QR y acciones masivas.



## frontend/js/product-qr.js

- `load()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `toast()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `esc()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `img()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `qrUrl()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `variationLabel()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `qrPreview()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `render()` — Productos, variaciones, imágenes, QR y acciones masivas.

- `openPrintWindow()` — Productos, variaciones, imágenes, QR y acciones masivas.



## frontend/js/accounts.js

- `load()` — Función auxiliar del módulo.

- `toast()` — Función auxiliar del módulo.

- `esc()` — Función auxiliar del módulo.

- `render()` — Función auxiliar del módulo.

- `catalogs()` — Función auxiliar del módulo.



## frontend/js/factory-dashboard.js

- `loadFactory()` — Operación de fábrica, pedidos, materiales e inventario.

- `initFactoryStatusFilter()` — Operación de fábrica, pedidos, materiales e inventario.

- `load()` — Operación de fábrica, pedidos, materiales e inventario.

- `esc()` — Operación de fábrica, pedidos, materiales e inventario.

- `imgUrl()` — Operación de fábrica, pedidos, materiales e inventario.

- `num()` — Operación de fábrica, pedidos, materiales e inventario.

- `parseFinishedDate()` — Operación de fábrica, pedidos, materiales e inventario.

- `getSundaySaturdayRange()` — Operación de fábrica, pedidos, materiales e inventario.

- `formatShortDate()` — Operación de fábrica, pedidos, materiales e inventario.

- `currentSundayWeekPieces()` — Operación de fábrica, pedidos, materiales e inventario.

- `renderMetaCard()` — Operación de fábrica, pedidos, materiales e inventario.

- `applySidebarState()` — Operación de fábrica, pedidos, materiales e inventario.

- `toggleSidebar()` — Operación de fábrica, pedidos, materiales e inventario.

- `toast()` — Operación de fábrica, pedidos, materiales e inventario.

- `registerDrilldown()` — Operación de fábrica, pedidos, materiales e inventario.

- `cardEmpty()` — Operación de fábrica, pedidos, materiales e inventario.

- `openDrilldown()` — Operación de fábrica, pedidos, materiales e inventario.

- `closeDrilldown()` — Operación de fábrica, pedidos, materiales e inventario.

- `wireDrilldowns()` — Operación de fábrica, pedidos, materiales e inventario.

- `renderStatusChart()` — Operación de fábrica, pedidos, materiales e inventario.

- `renderWeeklyChart()` — Operación de fábrica, pedidos, materiales e inventario.

- `renderRankChart()` — Operación de fábrica, pedidos, materiales e inventario.

- `renderOperatorsChart()` — Operación de fábrica, pedidos, materiales e inventario.

- `renderAdvancedCharts()` — Operación de fábrica, pedidos, materiales e inventario.

- `renderSimpleLists()` — Operación de fábrica, pedidos, materiales e inventario.

- `renderAll()` — Operación de fábrica, pedidos, materiales e inventario.

- `wire()` — Operación de fábrica, pedidos, materiales e inventario.

- `stats()` — Operación de fábrica, pedidos, materiales e inventario.

- `items()` — Operación de fábrica, pedidos, materiales e inventario.

- `statuses()` — Operación de fábrica, pedidos, materiales e inventario.

- `total()` — Operación de fábrica, pedidos, materiales e inventario.



## frontend/js/phone-dashboard.js

- `loadPhone()` — Indicadores, métricas y resumen de operación.

- `row()` — Indicadores, métricas y resumen de operación.

- `lastWeek()` — Indicadores, métricas y resumen de operación.



## frontend/js/factory-common.js

- `toast()` — Operación de fábrica, pedidos, materiales e inventario.

- `esc()` — Operación de fábrica, pedidos, materiales e inventario.

- `imgUrl()` — Operación de fábrica, pedidos, materiales e inventario.

- `makeSku()` — Operación de fábrica, pedidos, materiales e inventario.

- `swatch()` — Operación de fábrica, pedidos, materiales e inventario.

- `row()` — Operación de fábrica, pedidos, materiales e inventario.

- `fdToObj()` — Operación de fábrica, pedidos, materiales e inventario.

- `statusOk()` — Operación de fábrica, pedidos, materiales e inventario.

- `statusBad()` — Operación de fábrica, pedidos, materiales e inventario.



## frontend/js/factory-new-order.js

- `load()` — Operación de fábrica, pedidos, materiales e inventario.

- `parseDst()` — Operación de fábrica, pedidos, materiales e inventario.

- `searchSourceProducts()` — Operación de fábrica, pedidos, materiales e inventario.

- `blankSection()` — Operación de fábrica, pedidos, materiales e inventario.

- `calc()` — Operación de fábrica, pedidos, materiales e inventario.

- `capSelect()` — Operación de fábrica, pedidos, materiales e inventario.

- `colorPreview()` — Operación de fábrica, pedidos, materiales e inventario.

- `threadRows()` — Operación de fábrica, pedidos, materiales e inventario.

- `bindSectionEvents()` — Operación de fábrica, pedidos, materiales e inventario.

- `renderSections()` — Operación de fábrica, pedidos, materiales e inventario.

- `bitValue()` — Operación de fábrica, pedidos, materiales e inventario.

- `decodeDstDelta()` — Operación de fábrica, pedidos, materiales e inventario.

- `parseDstHeader()` — Operación de fábrica, pedidos, materiales e inventario.

- `readNum()` — Operación de fábrica, pedidos, materiales e inventario.

- `renderGlobalCap()` — Operación de fábrica, pedidos, materiales e inventario.

- `updateOrderSku()` — Operación de fábrica, pedidos, materiales e inventario.



## frontend/js/factory-order-list.js

- `load()` — Operación de fábrica, pedidos, materiales e inventario.

- `pad2()` — Operación de fábrica, pedidos, materiales e inventario.

- `toInputDate()` — Operación de fábrica, pedidos, materiales e inventario.

- `normalizeDate()` — Operación de fábrica, pedidos, materiales e inventario.

- `todayDate()` — Operación de fábrica, pedidos, materiales e inventario.

- `startOfCurrentWeek()` — Operación de fábrica, pedidos, materiales e inventario.

- `shiftMonths()` — Operación de fábrica, pedidos, materiales e inventario.

- `shiftYears()` — Operación de fábrica, pedidos, materiales e inventario.

- `setRange()` — Operación de fábrica, pedidos, materiales e inventario.

- `effectiveDateRange()` — Operación de fábrica, pedidos, materiales e inventario.

- `applyClientFilters()` — Operación de fábrica, pedidos, materiales e inventario.

- `money()` — Operación de fábrica, pedidos, materiales e inventario.

- `priorityClass()` — Operación de fábrica, pedidos, materiales e inventario.

- `orderTitle()` — Operación de fábrica, pedidos, materiales e inventario.

- `orderSku()` — Operación de fábrica, pedidos, materiales e inventario.

- `orderImage()` — Operación de fábrica, pedidos, materiales e inventario.

- `capImage()` — Operación de fábrica, pedidos, materiales e inventario.

- `capModelName()` — Operación de fábrica, pedidos, materiales e inventario.

- `capModelSku()` — Operación de fábrica, pedidos, materiales e inventario.

- `val()` — Operación de fábrica, pedidos, materiales e inventario.

- `fileButton()` — Operación de fábrica, pedidos, materiales e inventario.

- `downloadButton()` — Operación de fábrica, pedidos, materiales e inventario.

- `stepEvaText()` — Operación de fábrica, pedidos, materiales e inventario.

- `threadSteps()` — Operación de fábrica, pedidos, materiales e inventario.

- `sectionView()` — Operación de fábrica, pedidos, materiales e inventario.

- `stepEditor()` — Operación de fábrica, pedidos, materiales e inventario.

- `sectionEditor()` — Operación de fábrica, pedidos, materiales e inventario.

- `orderCard()` — Operación de fábrica, pedidos, materiales e inventario.

- `buildEditFormData()` — Operación de fábrica, pedidos, materiales e inventario.

- `render()` — Operación de fábrica, pedidos, materiales e inventario.



## frontend/js/factory-inventory.js

- `load()` — Operación de fábrica, pedidos, materiales e inventario.

- `itemList()` — Operación de fábrica, pedidos, materiales e inventario.

- `hasArea()` — Operación de fábrica, pedidos, materiales e inventario.

- `area()` — Operación de fábrica, pedidos, materiales e inventario.

- `renderItem()` — Operación de fábrica, pedidos, materiales e inventario.

- `render()` — Operación de fábrica, pedidos, materiales e inventario.



## frontend/js/factory-catalogs.js

- `load()` — Operación de fábrica, pedidos, materiales e inventario.

- `render()` — Operación de fábrica, pedidos, materiales e inventario.



## frontend/js/phone-scanner.js

- `showDetails()` — Función auxiliar del módulo.

- `showTrace()` — Función auxiliar del módulo.

- `processUploadCode()` — Función auxiliar del módulo.

- `startCamera()` — Función auxiliar del módulo.

- `setTab()` — Función auxiliar del módulo.

- `normalizeScanText()` — Función auxiliar del módulo.

- `selectedUploadQty()` — Función auxiliar del módulo.

- `codeForDisplay()` — Función auxiliar del módulo.

- `history()` — Función auxiliar del módulo.

- `saveHistory()` — Función auxiliar del módulo.

- `renderHistory()` — Función auxiliar del módulo.

- `addError()` — Función auxiliar del módulo.

- `renderErrors()` — Función auxiliar del módulo.

- `stopActiveScanner()` — Función auxiliar del módulo.

- `loop()` — Función auxiliar del módulo.



## frontend/js/phone-gallery.js

- `loadCatalogs()` — Función auxiliar del módulo.

- `renderDetail()` — Función auxiliar del módulo.

- `shareProduct()` — Función auxiliar del módulo.

- `loadProductsFromServer()` — Función auxiliar del módulo.

- `load()` — Función auxiliar del módulo.

- `normalizeProductDetailPayload()` — Función auxiliar del módulo.

- `groupProducts()` — Función auxiliar del módulo.

- `groupOne()` — Función auxiliar del módulo.

- `variationName()` — Función auxiliar del módulo.

- `galleryDetailHtml()` — Función auxiliar del módulo.

- `plain()` — Función auxiliar del módulo.

- `lower()` — Función auxiliar del módulo.

- `sameId()` — Función auxiliar del módulo.

- `getCategory()` — Función auxiliar del módulo.

- `getSubcategory()` — Función auxiliar del módulo.

- `getSubsubcategory()` — Función auxiliar del módulo.

- `getCategoryId()` — Función auxiliar del módulo.

- `getSubcategoryId()` — Función auxiliar del módulo.

- `getSubsubcategoryId()` — Función auxiliar del módulo.

- `catalogName()` — Función auxiliar del módulo.

- `getColor()` — Función auxiliar del módulo.

- `getSearchBlob()` — Función auxiliar del módulo.

- `level()` — Función auxiliar del módulo.

- `fillSelectOptions()` — Función auxiliar del módulo.

- `fillCatalogSelect()` — Función auxiliar del módulo.

- `buildFallbackCatalogsFromProducts()` — Función auxiliar del módulo.

- `productMatchesCatalogSelection()` — Función auxiliar del módulo.

- `fillFilters()` — Función auxiliar del módulo.

- `fillDependentFilters()` — Función auxiliar del módulo.

- `card()` — Función auxiliar del módulo.

- `applyFilters()` — Función auxiliar del módulo.

- `render()` — Función auxiliar del módulo.

- `closeDetailsExcept()` — Función auxiliar del módulo.

- `wireCards()` — Función auxiliar del módulo.

- `buildProductsQuery()` — Función auxiliar del módulo.

- `readFilterStateFromDom()` — Función auxiliar del módulo.

- `found()` — Función auxiliar del módulo.

- `clean()` — Función auxiliar del módulo.

- `vs()` — Función auxiliar del módulo.

- `subsubs()` — Función auxiliar del módulo.

- `raw()` — Función auxiliar del módulo.



## frontend/js/phone-pos.js

- `loadOrders()` — Función auxiliar del módulo.

- `loadProducts()` — Función auxiliar del módulo.

- `loadCatalogs()` — Función auxiliar del módulo.

- `submitCreateOrder()` — Función auxiliar del módulo.

- `init()` — Función auxiliar del módulo.

- `normalizeText()` — Función auxiliar del módulo.

- `asArray()` — Función auxiliar del módulo.

- `toId()` — Función auxiliar del módulo.

- `sessionUser()` — Función auxiliar del módulo.

- `userChip()` — Función auxiliar del módulo.

- `normalizeLoadedOrder()` — Función auxiliar del módulo.

- `groupProducts()` — Función auxiliar del módulo.

- `inferClients()` — Función auxiliar del módulo.

- `catalogLabel()` — Función auxiliar del módulo.

- `fallbackCatalogFromProducts()` — Función auxiliar del módulo.

- `availableCategories()` — Función auxiliar del módulo.

- `availableSubcategories()` — Función auxiliar del módulo.

- `availableSubsubcategories()` — Función auxiliar del módulo.

- `availableSubsubsubcategories()` — Función auxiliar del módulo.

- `selectedCustomer()` — Función auxiliar del módulo.

- `selectedDriver()` — Función auxiliar del módulo.

- `shippingCost()` — Función auxiliar del módulo.

- `cartTotals()` — Función auxiliar del módulo.

- `productColorInfo()` — Función auxiliar del módulo.

- `productVariantLabel()` — Función auxiliar del módulo.

- `createFilteredProducts()` — Función auxiliar del módulo.

- `matchingCustomers()` — Función auxiliar del módulo.

- `createProductCard()` — Función auxiliar del módulo.

- `createCartRows()` — Función auxiliar del módulo.

- `createCustomerSummary()` — Función auxiliar del módulo.

- `createDriverSummary()` — Función auxiliar del módulo.

- `renderCreate()` — Función auxiliar del módulo.

- `bindCreateView()` — Función auxiliar del módulo.

- `processScannerInput()` — Función auxiliar del módulo.

- `openCreateProductModal()` — Función auxiliar del módulo.

- `render()` — Función auxiliar del módulo.

- `renderOrders()` — Función auxiliar del módulo.

- `normalizeOrderArray()` — Función auxiliar del módulo.

- `normalizeStatusValue()` — Función auxiliar del módulo.

- `statusLabel()` — Función auxiliar del módulo.

- `orderValue()` — Función auxiliar del módulo.

- `orderKv()` — Función auxiliar del módulo.

- `orderTotalsHtml()` — Función auxiliar del módulo.

- `orderItemsHtml()` — Función auxiliar del módulo.

- `orderStepsHtml()` — Función auxiliar del módulo.

- `orderCard()` — Función auxiliar del módulo.

- `renderClients()` — Función auxiliar del módulo.

- `renderProducts()` — Función auxiliar del módulo.

- `paintProducts()` — Función auxiliar del módulo.

- `stockLevel()` — Función auxiliar del módulo.

- `openReadOnlyProductDetail()` — Función auxiliar del módulo.

- `putClient()` — Función auxiliar del módulo.

- `first()` — Función auxiliar del módulo.

- `paintCustomerMatches()` — Función auxiliar del módulo.

- `matches()` — Función auxiliar del módulo.

- `vars()` — Función auxiliar del módulo.

- `close()` — Función auxiliar del módulo.

- `refreshTotal()` — Función auxiliar del módulo.

- `paint()` — Función auxiliar del módulo.



## frontend/js/home-sessions.js

- `loadUsers()` — Usuarios, permisos, sesiones y correos internos.

- `ensurePermissionCatalogWithProduction()` — Usuarios, permisos, sesiones y correos internos.

- `userPermissions()` — Usuarios, permisos, sesiones y correos internos.

- `selectedPermissionUser()` — Usuarios, permisos, sesiones y correos internos.

- `sessionName()` — Usuarios, permisos, sesiones y correos internos.

- `layout()` — Usuarios, permisos, sesiones y correos internos.

- `renderUserSelects()` — Usuarios, permisos, sesiones y correos internos.

- `renderPermissionChecks()` — Usuarios, permisos, sesiones y correos internos.

- `renderUsers()` — Usuarios, permisos, sesiones y correos internos.

- `fillUserForm()` — Usuarios, permisos, sesiones y correos internos.

- `saveSessionFromUser()` — Usuarios, permisos, sesiones y correos internos.

- `bind()` — Usuarios, permisos, sesiones y correos internos.



## frontend/js/phone-factory-resend-modal.js

- `resendOrder()` — Operación de fábrica, pedidos, materiales e inventario.

- `getFinishedOrder()` — Operación de fábrica, pedidos, materiales e inventario.

- `orderSku()` — Operación de fábrica, pedidos, materiales e inventario.

- `priorityText()` — Operación de fábrica, pedidos, materiales e inventario.

- `capName()` — Operación de fábrica, pedidos, materiales e inventario.

- `capSku()` — Operación de fábrica, pedidos, materiales e inventario.

- `stepEditor()` — Operación de fábrica, pedidos, materiales e inventario.

- `sectionEditor()` — Operación de fábrica, pedidos, materiales e inventario.

- `openModal()` — Operación de fábrica, pedidos, materiales e inventario.

- `closeModal()` — Operación de fábrica, pedidos, materiales e inventario.

- `collectForm()` — Operación de fábrica, pedidos, materiales e inventario.

- `asArray()` — Operación de fábrica, pedidos, materiales e inventario.

- `val()` — Operación de fábrica, pedidos, materiales e inventario.

- `field()` — Operación de fábrica, pedidos, materiales e inventario.

- `area()` — Operación de fábrica, pedidos, materiales e inventario.



## frontend/js/app.js

- `loadProducts()` — Función auxiliar del módulo.

- `createOrder()` — Función auxiliar del módulo.

- `loadBulkPreview()` — Función auxiliar del módulo.

- `legacyProcessScan()` — Función auxiliar del módulo.

- `startCamera()` — Función auxiliar del módulo.

- `cameraLoop()` — Función auxiliar del módulo.

- `loadMovements()` — Función auxiliar del módulo.

- `legacyLoad()` — Función auxiliar del módulo.

- `loadPosProducts()` — Función auxiliar del módulo.

- `refreshDashboardAnalytics()` — Función auxiliar del módulo.

- `processScan()` — Función auxiliar del módulo.

- `load()` — Función auxiliar del módulo.

- `startPosCameraV24()` — Función auxiliar del módulo.

- `detectQrFromSourceV24()` — Función auxiliar del módulo.

- `loopPosCameraV24()` — Función auxiliar del módulo.

- `loadUsersV30()` — Función auxiliar del módulo.

- `bindMassImagesV133()` — Función auxiliar del módulo.

- `loadShopifySyncV133()` — Función auxiliar del módulo.

- `toast()` — Función auxiliar del módulo.

- `img()` — Función auxiliar del módulo.

- `safeDataId()` — Función auxiliar del módulo.

- `wireTableNavigation()` — Función auxiliar del módulo.

- `lazyImgTag()` — Función auxiliar del módulo.

- `currentCartCustomerKey()` — Función auxiliar del módulo.

- `cartHistoryLabel()` — Función auxiliar del módulo.

- `cartStorageKey()` — Función auxiliar del módulo.

- `snapshotCartState()` — Función auxiliar del módulo.

- `restoreCartState()` — Función auxiliar del módulo.

- `saveActiveCartHistory()` — Función auxiliar del módulo.

- `loadCartHistoryForSelectedCustomer()` — Función auxiliar del módulo.

- `switchCartCustomer()` — Función auxiliar del módulo.

- `clearCurrentCartHistory()` — Función auxiliar del módulo.

- `updatePosDriverHint()` — Función auxiliar del módulo.

- `legacyOpt()` — Función auxiliar del módulo.

- `filteredSubs()` — Función auxiliar del módulo.

- `filteredSubSubs()` — Función auxiliar del módulo.

- `filteredSubSubSubs()` — Función auxiliar del módulo.

- `swatch()` — Función auxiliar del módulo.

- `wireDependent()` — Función auxiliar del módulo.

- `openView()` — Función auxiliar del módulo.

- `deriveBaseSku()` — Función auxiliar del módulo.

- `productBaseSku()` — Función auxiliar del módulo.

- `friendlySizeLabel()` — Función auxiliar del módulo.

- `productSizesText()` — Función auxiliar del módulo.

- `qrIconSvg()` — Función auxiliar del módulo.

- `productFilterQs()` — Función auxiliar del módulo.

- `groupedProducts()` — Función auxiliar del módulo.

- `legacyRenderProducts()` — Función auxiliar del módulo.

- `renderCatalogTree()` — Función auxiliar del módulo.

- `modalVariations()` — Función auxiliar del módulo.

- `selectedModalVariation()` — Función auxiliar del módulo.

- `getModalQty()` — Función auxiliar del módulo.

- `updateModalTotals()` — Función auxiliar del módulo.

- `renderModalVariationPills()` — Función auxiliar del módulo.

- `openPosProductModal()` — Función auxiliar del módulo.

- `closePosProductModal()` — Función auxiliar del módulo.

- `addModalToCart()` — Función auxiliar del módulo.

- `addToCart()` — Función auxiliar del módulo.

- `statusClass()` — Función auxiliar del módulo.

- `statusPretty()` — Función auxiliar del módulo.

- `v54EnhanceSelectVisual()` — Función auxiliar del módulo.

- `selectLabelFor()` — Función auxiliar del módulo.

- `v54RenderSelectHelper()` — Función auxiliar del módulo.

- `v54EnhanceAllSelects()` — Función auxiliar del módulo.

- `normalizePhoneText()` — Función auxiliar del módulo.

- `customerOptionLabel()` — Función auxiliar del módulo.

- `selectedPosCustomer()` — Función auxiliar del módulo.

- `setPosCustomer()` — Función auxiliar del módulo.

- `renderPosCustomerOptions()` — Función auxiliar del módulo.

- `bindPosCustomerPicker()` — Función auxiliar del módulo.

- `getShippingCost()` — Función auxiliar del módulo.

- `getCartTotals()` — Función auxiliar del módulo.

- `renderCart()` — Función auxiliar del módulo.

- `money()` — Función auxiliar del módulo.

- `renderCategorySizeRules()` — Función auxiliar del módulo.

- `bulkPayload()` — Función auxiliar del módulo.

- `stopCamera()` — Función auxiliar del módulo.

- `statusMeta()` — Función auxiliar del módulo.

- `orderStatusOptions()` — Función auxiliar del módulo.

- `statusBadge()` — Función auxiliar del módulo.

- `legacyRenderStats()` — Función auxiliar del módulo.

- `fiscalProfileForOrder()` — Función auxiliar del módulo.

- `docHtml()` — Función auxiliar del módulo.

- `printDoc()` — Función auxiliar del módulo.

- `downloadDoc()` — Función auxiliar del módulo.

- `recalcOrderEditableTotals()` — Función auxiliar del módulo.

- `renderOrders()` — Función auxiliar del módulo.

- `legacyRenderCustomers()` — Función auxiliar del módulo.

- `renderFiscalProfiles()` — Función auxiliar del módulo.

- `renderMovements()` — Función auxiliar del módulo.

- `colorOption()` — Función auxiliar del módulo.

- `opt()` — Función auxiliar del módulo.

- `bindCatalogNestedSelectorsV60()` — Función auxiliar del módulo.

- `fillSelects()` — Función auxiliar del módulo.

- `qsFromPos()` — Función auxiliar del módulo.

- `renderProductPagination()` — Función auxiliar del módulo.

- `renderProducts()` — Función auxiliar del módulo.

- `renderStats()` — Función auxiliar del módulo.

- `esc()` — Función auxiliar del módulo.

- `fmtMoney()` — Función auxiliar del módulo.

- `numFmt()` — Función auxiliar del módulo.

- `safeImgUrl()` — Función auxiliar del módulo.

- `normalizeHex()` — Función auxiliar del módulo.

- `arrayToMap()` — Función auxiliar del módulo.

- `setupDashboardDrilldown()` — Función auxiliar del módulo.

- `resetDashboardDrilldowns()` — Autenticación, sesiones y recuperación de contraseña.

- `registerDashboardDrilldown()` — Función auxiliar del módulo.

- `openDashboardDrilldown()` — Función auxiliar del módulo.

- `wireDashboardDrilldowns()` — Función auxiliar del módulo.

- `buildDashboardMiniChart()` — Función auxiliar del módulo.

- `topProductsByStock()` — Función auxiliar del módulo.

- `topCategoriesByProducts()` — Función auxiliar del módulo.

- `buildSeriesFromStatusCounts()` — Función auxiliar del módulo.

- `buildTooltipProductList()` — Función auxiliar del módulo.

- `renderDashboardAnalytics()` — Función auxiliar del módulo.

- `renderLineChart()` — Función auxiliar del módulo.

- `renderCustomers()` — Función auxiliar del módulo.

- `renderDrivers()` — Función auxiliar del módulo.

- `renderBrands()` — Función auxiliar del módulo.

- `parseScanTextV24()` — Función auxiliar del módulo.

- `addScanToCartV24()` — Función auxiliar del módulo.

- `bindV24()` — Función auxiliar del módulo.

- `stopPosCameraV24()` — Función auxiliar del módulo.

- `bindQrImageV24()` — Función auxiliar del módulo.

- `ensurePermissionCatalogWithProduction()` — Función auxiliar del módulo.

- `userPermissionsV30()` — Función auxiliar del módulo.

- `selectedPermissionUserV30()` — Función auxiliar del módulo.

- `renderUserSelectsV30()` — Función auxiliar del módulo.

- `renderPermissionChecksV30()` — Función auxiliar del módulo.

- `renderUsersV30()` — Función auxiliar del módulo.

- `fillUserFormV30()` — Función auxiliar del módulo.

- `bindUsersV30()` — Función auxiliar del módulo.

- `initUsersV30IfPresent()` — Función auxiliar del módulo.

- `catalogSafe()` — Función auxiliar del módulo.

- `fallbackStatusClass()` — Función auxiliar del módulo.

- `fallbackStatusPretty()` — Función auxiliar del módulo.

- `safeImg()` — Función auxiliar del módulo.

- `getText()` — Función auxiliar del módulo.

- `meta()` — Función auxiliar del módulo.

- `sync()` — Función auxiliar del módulo.

- `positionPanel()` — Función auxiliar del módulo.

- `renderOptions()` — Función auxiliar del módulo.

- `open()` — Función auxiliar del módulo.

- `enhance()` — Función auxiliar del módulo.

- `renderMassImageResults()` — Función auxiliar del módulo.

- `toggleShopifyScheduleFields()` — Función auxiliar del módulo.

- `bindShopifySyncV133()` — Función auxiliar del módulo.

- `d()` — Función auxiliar del módulo.

- `color()` — Función auxiliar del módulo.

- `first()` — Función auxiliar del módulo.

- `vars()` — Función auxiliar del módulo.

- `cats()` — Función auxiliar del módulo.

- `apply()` — Función auxiliar del módulo.

- `c()` — Función auxiliar del módulo.

- `b()` — Función auxiliar del módulo.

- `s()` — Función auxiliar del módulo.

- `a()` — Función auxiliar del módulo.

- `rows()` — Función auxiliar del módulo.

- `text()` — Función auxiliar del módulo.

- `r()` — Función auxiliar del módulo.

- `bind()` — Función auxiliar del módulo.

- `hide()` — Función auxiliar del módulo.

- `statsHtml()` — Función auxiliar del módulo.

- `listHtml()` — Función auxiliar del módulo.

- `series()` — Función auxiliar del módulo.

- `extra()` — Función auxiliar del módulo.

- `topProducts()` — Función auxiliar del módulo.

- `topColors()` — Función auxiliar del módulo.

- `financeCards()` — Función auxiliar del módulo.

- `ordersSeries()` — Función auxiliar del módulo.

- `inventorySeries()` — Función auxiliar del módulo.

- `financeSeries()` — Función auxiliar del módulo.

- `data()` — Función auxiliar del módulo.

- `placeTooltip()` — Función auxiliar del módulo.

- `baseY()` — Función auxiliar del módulo.

- `term()` — Función auxiliar del módulo.

- `u()` — Función auxiliar del módulo.

- `key()` — Función auxiliar del módulo.

- `cls()` — Función auxiliar del módulo.

- `pretty()` — Función auxiliar del módulo.

- `sidebarW()` — Función auxiliar del módulo.

- `topbarH()` — Función auxiliar del módulo.

- `schedules()` — Función auxiliar del módulo.

- `runs()` — Función auxiliar del módulo.



## frontend/js/login.js

- `msg()` — Función auxiliar del módulo.



## frontend/js/reset-password.js

- `msg()` — Función auxiliar del módulo.



## frontend/js/phone-factory.js

- `resendFactoryOrderMobile()` — Operación de fábrica, pedidos, materiales e inventario.

- `load()` — Operación de fábrica, pedidos, materiales e inventario.

- `setTab()` — Operación de fábrica, pedidos, materiales e inventario.

- `asArray()` — Operación de fábrica, pedidos, materiales e inventario.

- `moneyCompact()` — Operación de fábrica, pedidos, materiales e inventario.

- `orderTitle()` — Operación de fábrica, pedidos, materiales e inventario.

- `orderSku()` — Operación de fábrica, pedidos, materiales e inventario.

- `orderImage()` — Operación de fábrica, pedidos, materiales e inventario.

- `capImage()` — Operación de fábrica, pedidos, materiales e inventario.

- `capModelName()` — Operación de fábrica, pedidos, materiales e inventario.

- `capModelSku()` — Operación de fábrica, pedidos, materiales e inventario.

- `priorityText()` — Operación de fábrica, pedidos, materiales e inventario.

- `fileChip()` — Operación de fábrica, pedidos, materiales e inventario.

- `stepEvaText()` — Operación de fábrica, pedidos, materiales e inventario.

- `threadStepsMobile()` — Operación de fábrica, pedidos, materiales e inventario.

- `sectionMobileCard()` — Operación de fábrica, pedidos, materiales e inventario.

- `phoneOrderMobileActions()` — Operación de fábrica, pedidos, materiales e inventario.

- `phoneOrderDetailsCard()` — Operación de fábrica, pedidos, materiales e inventario.

- `parseFinishedDate()` — Operación de fábrica, pedidos, materiales e inventario.

- `getSundaySaturdayRange()` — Operación de fábrica, pedidos, materiales e inventario.

- `formatShortDate()` — Operación de fábrica, pedidos, materiales e inventario.

- `currentSundayWeekPieces()` — Operación de fábrica, pedidos, materiales e inventario.

- `renderFactoryDashboard()` — Operación de fábrica, pedidos, materiales e inventario.

- `bindPhoneFactoryOrderActions()` — Operación de fábrica, pedidos, materiales e inventario.

- `authUser()` — Operación de fábrica, pedidos, materiales e inventario.

- `normalizePerm()` — Operación de fábrica, pedidos, materiales e inventario.

- `row()` — Operación de fábrica, pedidos, materiales e inventario.

- `stat()` — Operación de fábrica, pedidos, materiales e inventario.

- `section()` — Operación de fábrica, pedidos, materiales e inventario.

- `inv()` — Operación de fábrica, pedidos, materiales e inventario.

- `c()` — Operación de fábrica, pedidos, materiales e inventario.



## frontend/js/auth-guard.js

- `publicPage()` — Autenticación, sesiones y recuperación de contraseña.

- `normPerm()` — Autenticación, sesiones y recuperación de contraseña.

- `hasOnlyBordado()` — Autenticación, sesiones y recuperación de contraseña.

- `addWatermark()` — Autenticación, sesiones y recuperación de contraseña.

- `permissions()` — Autenticación, sesiones y recuperación de contraseña.



## frontend/js/phone-common.js

- `globalPhoneSearch()` — Función auxiliar del módulo.

- `resolveProduct()` — Función auxiliar del módulo.

- `productName()` — Función auxiliar del módulo.

- `productSku()` — Función auxiliar del módulo.

- `productImages()` — Función auxiliar del módulo.

- `productStock()` — Función auxiliar del módulo.

- `productPrice()` — Función auxiliar del módulo.

- `stars()` — Función auxiliar del módulo.

- `toast()` — Función auxiliar del módulo.

- `wireGlobalSearch()` — Función auxiliar del módulo.

- `phoneShell()` — Función auxiliar del módulo.

- `bottomNav()` — Función auxiliar del módulo.

- `productDetailHtml()` — Función auxiliar del módulo.

- `esc()` — Función auxiliar del módulo.

- `money()` — Función auxiliar del módulo.

- `num()` — Función auxiliar del módulo.

- `safeImg()` — Función auxiliar del módulo.

- `push()` — Función auxiliar del módulo.


