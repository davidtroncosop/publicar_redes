export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  MAKE_WEBHOOK_URL?: string; // Configured via secrets
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export default {
  // Handle HTTP requests
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    // Handle CORS preflight
    if (method === "OPTIONS") {
      return new Response(null, {
        headers: CORS_HEADERS,
      });
    }

    try {
      // API Routes
      if (path === "/api/metrics" && method === "GET") {
        return await handleGetMetrics(env);
      }
      
      if (path === "/api/posts" && method === "GET") {
        return await handleGetPosts(url, env);
      }
      
      if (path === "/api/posts" && method === "POST") {
        return await handleCreatePost(request, env, url.origin);
      }
      
      if (path.startsWith("/api/posts/") && path.endsWith("/approve") && method === "POST") {
        const id = parseInt(path.split("/")[3]);
        return await handleApprovePost(id, request, env);
      }
      
      if (path.startsWith("/api/posts/") && path.endsWith("/skip") && method === "POST") {
        const id = parseInt(path.split("/")[3]);
        return await handleSkipPost(id, env);
      }

      if (path.startsWith("/api/posts/") && path.endsWith("/restore") && method === "POST") {
        const id = parseInt(path.split("/")[3]);
        return await handleRestorePost(id, env);
      }
      
      if (path === "/api/posts/bulk-approve" && method === "POST") {
        return await handleBulkApprovePosts(request, env);
      }
      
      if (path.startsWith("/api/posts/") && method === "PUT") {
        const id = parseInt(path.split("/")[3]);
        return await handleUpdatePost(id, request, env);
      }
      
      if (path.startsWith("/api/posts/") && path.endsWith("/publish") && method === "POST") {
        const id = parseInt(path.split("/")[3]);
        return await handlePublishPost(id, env, url.origin);
      }

      if (path === "/api/profesores" && method === "GET") {
        return await handleGetProfesores(env);
      }
      
      if (path === "/api/profesores" && method === "POST") {
        return await handleCreateProfesor(request, env);
      }
      
      if (path.startsWith("/api/profesores/") && path.endsWith("/toggle") && method === "PUT") {
        const id = parseInt(path.split("/")[3]);
        return await handleToggleProfesor(id, request, env);
      }

      // Serve images stored in R2
      if (path.startsWith("/api/images/") && method === "GET") {
        const key = path.split("/")[3];
        return await handleServeImage(key, env);
      }

      // 404 Not Found
      return jsonResponse({ error: "Route not found" }, 404);
    } catch (err: any) {
      return jsonResponse({ error: err.message || "Internal server error" }, 500);
    }
  },

  // Cron trigger for scheduled publishing
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(publishScheduledPosts(env));
  }
};

// Helper function to return JSON response with CORS headers
function jsonResponse(data: any, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json"
    }
  });
}

// 1. Get daily metrics
async function handleGetMetrics(env: Env): Promise<Response> {
  const today = new Date().toISOString().slice(0, 10);
  
  // Total generated today (created after today 00:00:00)
  const genToday = await env.DB.prepare(
    "SELECT COUNT(*) as count FROM posts WHERE date(created_at) = date(?)"
  ).bind(today).first<{ count: number }>();

  // Total pending
  const pending = await env.DB.prepare(
    "SELECT COUNT(*) as count FROM posts WHERE estado = 'pendiente'"
  ).first<{ count: number }>();

  // Total approved
  const approved = await env.DB.prepare(
    "SELECT COUNT(*) as count FROM posts WHERE estado = 'aprobado'"
  ).first<{ count: number }>();

  // Total published this week (last 7 days)
  const publishedWeek = await env.DB.prepare(
    "SELECT COUNT(*) as count FROM posts WHERE estado = 'publicado' AND datetime(fecha_publicacion) >= datetime('now', '-7 days')"
  ).first<{ count: number }>();

  return jsonResponse({
    generados_hoy: genToday?.count || 0,
    pendientes: pending?.count || 0,
    aprobados: approved?.count || 0,
    publicados_semana: publishedWeek?.count || 0
  });
}

// 2. Get posts with filtering
async function handleGetPosts(url: URL, env: Env): Promise<Response> {
  const estado = url.searchParams.get("estado");
  const profesor_id = url.searchParams.get("profesor_id");
  const limit = parseInt(url.searchParams.get("limit") || "50");

  let query = `
    SELECT p.*, d.nombre as profesor_nombre, d.cargo as profesor_cargo, d.departamento as profesor_departamento, d.color as profesor_color, d.avatar_url as profesor_avatar_url
    FROM posts p
    LEFT JOIN profesores d ON p.profesor_id = d.id
  `;
  
  const conditions: string[] = [];
  const bindings: any[] = [];

  if (estado) {
    conditions.push("p.estado = ?");
    bindings.push(estado);
  }
  if (profesor_id) {
    conditions.push("p.profesor_id = ?");
    bindings.push(parseInt(profesor_id));
  }

  if (conditions.length > 0) {
    query += " WHERE " + conditions.join(" AND ");
  }

  // Order logic: 
  // - Pending: newest first
  // - Approved: scheduled time order (asc)
  // - Descartado/Publicado: newest first
  if (estado === "aprobado") {
    query += " ORDER BY p.fecha_programada ASC";
  } else {
    query += " ORDER BY p.id DESC";
  }

  query += " LIMIT ?";
  bindings.push(limit);

  const { results } = await env.DB.prepare(query).bind(...bindings).all();
  return jsonResponse(results);
}

// 3. Create new post (Scraper API endpoint)
async function handleCreatePost(request: Request, env: Env, origin: string): Promise<Response> {
  const body: any = await request.json();
  const {
    profesor_id,
    divulgador_id, // Fallback support
    fuente_original_url,
    fuente_texto_original,
    tema_inspirado,
    categoria,
    caption_generado,
    image_base64 // Optional base64 image data to upload to R2
  } = body;

  const targetProfesorId = profesor_id || divulgador_id;

  if (!targetProfesorId || !caption_generado) {
    return jsonResponse({ error: "Missing required fields: profesor_id and caption_generado" }, 400);
  }

  let image_url = "";
  let image_key = "";

  if (image_base64) {
    try {
      // Decode base64 image
      const binaryString = atob(image_base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      // Generate a unique image filename/key
      image_key = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}.png`;

      // Upload to R2 Bucket
      await env.BUCKET.put(image_key, bytes.buffer, {
        httpMetadata: { contentType: "image/png" }
      });

      // R2 proxy URL from this worker
      image_url = `${origin}/api/images/${image_key}`;
    } catch (e: any) {
      return jsonResponse({ error: "Failed to upload image to R2: " + e.message }, 500);
    }
  }

  const result = await env.DB.prepare(`
    INSERT INTO posts (profesor_id, fuente_original_url, fuente_texto_original, tema_inspirado, categoria, caption_generado, image_url, image_key, estado)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pendiente')
  `).bind(
    targetProfesorId,
    fuente_original_url || null,
    fuente_texto_original || null,
    tema_inspirado || null,
    categoria || 'Investigación',
    caption_generado,
    image_url || null,
    image_key || null
  ).run();

  return jsonResponse({ success: true, id: result.meta.last_row_id, image_url });
}

// 4. Update post content (edit caption, image, or scheduled time)
async function handleUpdatePost(id: number, request: Request, env: Env): Promise<Response> {
  const body: any = await request.json();
  const { caption_generado, fecha_programada, categoria } = body;

  if (caption_generado !== undefined && fecha_programada !== undefined && categoria !== undefined) {
    await env.DB.prepare(
      "UPDATE posts SET caption_generado = ?, fecha_programada = ?, categoria = ? WHERE id = ?"
    ).bind(caption_generado, fecha_programada, categoria, id).run();
  } else if (caption_generado !== undefined && fecha_programada !== undefined) {
    await env.DB.prepare(
      "UPDATE posts SET caption_generado = ?, fecha_programada = ? WHERE id = ?"
    ).bind(caption_generado, fecha_programada, id).run();
  } else if (caption_generado !== undefined) {
    await env.DB.prepare(
      "UPDATE posts SET caption_generado = ? WHERE id = ?"
    ).bind(caption_generado, id).run();
  } else if (fecha_programada !== undefined) {
    await env.DB.prepare(
      "UPDATE posts SET fecha_programada = ? WHERE id = ?"
    ).bind(fecha_programada, id).run();
  } else if (categoria !== undefined) {
    await env.DB.prepare(
      "UPDATE posts SET categoria = ? WHERE id = ?"
    ).bind(categoria, id).run();
  }

  return jsonResponse({ success: true });
}

// 5. Approve single post
async function handleApprovePost(id: number, request: Request, env: Env): Promise<Response> {
  const body: any = await request.json().catch(() => ({}));
  let { fecha_programada } = body;

  // If no scheduled date was sent, let's schedule for 3 hours from now by default
  if (!fecha_programada) {
    const future = new Date(Date.now() + 3 * 60 * 60 * 1000);
    // Format as YYYY-MM-DD HH:MM:SS
    fecha_programada = future.toISOString().replace('T', ' ').slice(0, 19);
  }

  await env.DB.prepare(
    "UPDATE posts SET estado = 'aprobado', fecha_programada = ? WHERE id = ?"
  ).bind(fecha_programada, id).run();

  return jsonResponse({ success: true, fecha_programada });
}

// 6. Skip / Reject post
async function handleSkipPost(id: number, env: Env): Promise<Response> {
  await env.DB.prepare(
    "UPDATE posts SET estado = 'descartado', fecha_programada = NULL WHERE id = ?"
  ).bind(id).run();

  return jsonResponse({ success: true });
}

// Restore skipped post back to pending
async function handleRestorePost(id: number, env: Env): Promise<Response> {
  await env.DB.prepare(
    "UPDATE posts SET estado = 'pendiente', fecha_programada = NULL WHERE id = ?"
  ).bind(id).run();

  return jsonResponse({ success: true });
}

// 7. Bulk approve multiple posts
async function handleBulkApprovePosts(request: Request, env: Env): Promise<Response> {
  const body: any = await request.json();
  const { ids, start_time, interval_hours } = body; // ids is number[]

  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    return jsonResponse({ error: "Missing ids array" }, 400);
  }

  const interval = interval_hours || 3;
  let baseTime = start_time ? new Date(start_time) : new Date();

  // If baseTime is in the past, move it forward
  if (baseTime.getTime() < Date.now()) {
    baseTime = new Date();
  }

  const statements = ids.map((id, index) => {
    const scheduledTime = new Date(baseTime.getTime() + index * interval * 60 * 60 * 1000);
    const formattedDate = scheduledTime.toISOString().replace('T', ' ').slice(0, 19);
    
    return env.DB.prepare(
      "UPDATE posts SET estado = 'aprobado', fecha_programada = ? WHERE id = ?"
    ).bind(formattedDate, id);
  });

  await env.DB.batch(statements);
  return jsonResponse({ success: true, message: `Approved ${ids.length} posts` });
}

// 8. Force publish a post immediately via API
async function handlePublishPost(id: number, env: Env, origin: string): Promise<Response> {
  const post = await env.DB.prepare(
    "SELECT p.*, d.nombre as profesor_nombre FROM posts p LEFT JOIN profesores d ON p.profesor_id = d.id WHERE p.id = ?"
  ).bind(id).first<any>();

  if (!post) {
    return jsonResponse({ error: "Post not found" }, 404);
  }

  const success = await sendToMakeWebhook(post, env);
  if (success) {
    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
    await env.DB.prepare(
      "UPDATE posts SET estado = 'publicado', fecha_publicacion = ? WHERE id = ?"
    ).bind(nowStr, id).run();
    return jsonResponse({ success: true });
  } else {
    return jsonResponse({ error: "Failed to publish via Make.com webhook" }, 500);
  }
}

// 9. Get all profesores
async function handleGetProfesores(env: Env): Promise<Response> {
  const { results } = await env.DB.prepare(
    "SELECT * FROM profesores ORDER BY id ASC"
  ).all();
  return jsonResponse(results);
}

// 10. Create new profesor
async function handleCreateProfesor(request: Request, env: Env): Promise<Response> {
  const body: any = await request.json();
  const { nombre, linkedin_url, cargo, departamento, contexto, color, avatar_url } = body;

  if (!nombre || !linkedin_url) {
    return jsonResponse({ error: "Missing required fields: nombre and linkedin_url" }, 400);
  }

  const finalColor = color || "#1B3A5C";
  const finalCargo = cargo || "Profesor Adjunto";
  const finalDepartamento = departamento || "Medicina";
  const finalContexto = contexto || "";
  const finalAvatar = avatar_url || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&h=150&fit=crop";

  try {
    const result = await env.DB.prepare(`
      INSERT INTO profesores (nombre, linkedin_url, cargo, departamento, contexto, color, avatar_url, activo)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `).bind(nombre, linkedin_url, finalCargo, finalDepartamento, finalContexto, finalColor, finalAvatar).run();
    
    return jsonResponse({
      success: true,
      id: result.meta.last_row_id,
      nombre,
      linkedin_url,
      cargo: finalCargo,
      departamento: finalDepartamento,
      contexto: finalContexto,
      color: finalColor,
      avatar_url: finalAvatar,
      activo: 1
    });
  } catch (e: any) {
    if (e.message.includes("UNIQUE constraint")) {
      return jsonResponse({ error: "Este profesor ya está registrado." }, 409);
    }
    throw e;
  }
}

// 11. Toggle profesor active/inactive status
async function handleToggleProfesor(id: number, request: Request, env: Env): Promise<Response> {
  const body: any = await request.json();
  const { activo } = body; // 0 or 1

  if (activo === undefined) {
    return jsonResponse({ error: "Missing activo state" }, 400);
  }

  await env.DB.prepare(
    "UPDATE profesores SET activo = ? WHERE id = ?"
  ).bind(activo, id).run();

  return jsonResponse({ success: true });
}

// 12. Serve files from R2
async function handleServeImage(key: string, env: Env): Promise<Response> {
  const object = await env.BUCKET.get(key);
  if (!object) {
    return new Response("Image Not Found", { status: 404 });
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Cache-Control", "public, max-age=31536000");

  return new Response(object.body, {
    headers
  });
}

// --- Background Job Functions ---

// Check and publish scheduled posts
async function publishScheduledPosts(env: Env): Promise<void> {
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  
  // Find all posts that are approved and their scheduled time has arrived or passed
  const { results } = await env.DB.prepare(`
    SELECT p.*, d.nombre as profesor_nombre
    FROM posts p
    LEFT JOIN profesores d ON p.profesor_id = d.id
    WHERE p.estado = 'aprobado' AND datetime(p.fecha_programada) <= datetime(?)
  `).bind(now).all<any>();

  for (const post of results) {
    console.log(`Publishing post ${post.id} scheduled for ${post.fecha_programada}`);
    const success = await sendToMakeWebhook(post, env);
    if (success) {
      const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
      await env.DB.prepare(
        "UPDATE posts SET estado = 'publicado', fecha_publicacion = ? WHERE id = ?"
      ).bind(nowStr, post.id).run();
      console.log(`Successfully published post ${post.id}`);
    } else {
      console.error(`Failed to publish scheduled post ${post.id}`);
    }
  }
}

// Post helper to make.com webhook
async function sendToMakeWebhook(post: any, env: Env): Promise<boolean> {
  const webhookUrl = env.MAKE_WEBHOOK_URL;
  if (!webhookUrl) {
    console.warn("MAKE_WEBHOOK_URL is not set. Simulating successful post to Instagram.");
    return true; // Simulate success in development if not configured
  }

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        post_id: post.id,
        profesor: post.profesor_nombre,
        caption: post.caption_generado,
        image_url: post.image_url,
        source_url: post.fuente_original_url,
        tema: post.tema_inspirado,
        categoria: post.categoria
      })
    });

    return response.ok;
  } catch (error) {
    console.error("Error calling Make.com webhook:", error);
    return false;
  }
}
