import swaggerUi from 'swagger-ui-express';

const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Luxury Stay HMS API',
    version: '1.0.0',
    description: 'Multi-branch Hotel Management System API for LuxuryStay Hospitality.',
  },
  servers: [{ url: '/api/v1', description: 'API v1' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'API and database health status',
        responses: {
          200: { description: 'Server and database connected' },
          503: { description: 'Database unavailable' },
        },
      },
    },
  },
};

export function registerRouteDocs(routePath, pathItem) {
  openApiSpec.paths[routePath] = {
    ...(openApiSpec.paths[routePath] || {}),
    ...pathItem,
  };
}

export function mountSwaggerDocs(app) {
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
  app.get('/api/docs.json', (_req, res) => res.json(openApiSpec));
}
