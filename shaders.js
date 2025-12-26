export const vertexShader = `
    varying vec2 vUV;

    void main() {
        vUV = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
`;
export const fragmentShader = `
    precision highp float;

    varying vec2 vUV;

    uniform vec2  uOffset;
    uniform vec2  uResolution;
    uniform vec4  uHoverColor;
    uniform vec4  uBackgroundColor;
    uniform vec2  uMousePos;
    uniform float uZoom;

    uniform float uCellSize;
    uniform float uTextureCount;

    // <<< ADD THIS LINE to fix the compile error
    uniform vec4  uBorderColor;

    uniform sampler2D uImageAtlas;
    uniform sampler2D uTextAtlas;

    void main() {
        // --- Normalized centered coordinates ---
        vec2 screenUV = (vUV - 0.5) * 2.0;
        float radius = length(screenUV);
        float distortion = 1.0 - 0.05 * radius * radius;

        vec2 distortedUV = screenUV * distortion;

        // --- Aspect ratio correction ---
        vec2 aspectRatio = vec2(uResolution.x / uResolution.y, 1.0);
        vec2 worldCoord = distortedUV * aspectRatio;

        // --- Zoom + pan ---
        worldCoord = worldCoord / uZoom;
        worldCoord += uOffset;

        // --- Convert world position into cell coordinate ---
        vec2 cellPos = worldCoord / uCellSize;
        vec2 cellID = floor(cellPos);
        vec2 cellUV = fract(cellPos);

        // --- Mouse screen UV ---
        vec2 mouseScreenUV = (uMousePos / uResolution) * 2.0 - 1.0;
        mouseScreenUV.y *= -1.0;

        float mouseRadius = length(mouseScreenUV);
        float mouseDistort = 1.0 + 0.08 * mouseRadius * mouseRadius;
        vec2 mouseDistortedUV = mouseScreenUV * mouseDistort;
        vec2 mouseWorld = mouseDistortedUV * aspectRatio;

        // --- Zoom + pan for mouse ---
        mouseWorld *= uZoom;
        mouseWorld += uOffset;

        vec2 mouseCellPos = mouseWorld / uCellSize;
        vec2 mouseCellID = floor(mouseCellPos);

        // --- Hover detection ---
        vec2 cellCenter = cellID + 0.5;
        vec2 mouseCenter = mouseCellID + 0.5;

        float cellDist = length(cellCenter - mouseCenter);
        float hoverIntensity = 1.0 - smoothstep(0.4, 0.7, cellDist);

        bool isHovered = hoverIntensity > 0.004;

        // --- Background base color ---
        vec3 color = uBackgroundColor.rgb;

        if (isHovered) {
            color = mix(color, uHoverColor.rgb, hoverIntensity * uHoverColor.a);
        }

        // --- Thin grid / border lines (visible but not thicker) ---
        float lineWidth = 0.002;   // thin but visible

        float gridX = 1.0 - smoothstep(lineWidth, lineWidth * 2.0, min(cellUV.x, 1.0 - cellUV.x));
        float gridY = 1.0 - smoothstep(lineWidth, lineWidth * 2.0, min(cellUV.y, 1.0 - cellUV.y));

        float gridMask = clamp(max(gridX, gridY), 0.0, 1.0);

        // apply border color (thin)
        color = mix(color, uBorderColor.rgb, gridMask * uBorderColor.a);

        // --- Image box mask ---
        float imageSize = 0.6;
        float imageBorder = (1.0 - imageSize) * 0.5;

        vec2 imageUV = (cellUV - imageBorder) / imageSize;
        float edge = 0.01;

        vec2 imageMask = smoothstep(-edge, edge, imageUV) *
                         smoothstep(-edge, edge, 1.0 - imageUV);

        float imageAlpha = imageMask.x * imageMask.y;
        bool inImageArea = imageUV.x >= 0.0 && imageUV.x <= 1.0 &&
                           imageUV.y >= 0.0 && imageUV.y <= 1.0;

        // --- Text area mask ---
        float textHeight = 0.08;
        float textY = 0.82;

        bool inTextArea = cellUV.x >= 0.05 && cellUV.x <= 0.95 &&
                          cellUV.y >= textY && cellUV.y <= textY + textHeight;

        float textIndex = mod(cellID.x + cellID.y * 3.0, uTextureCount);

        // --- Sample image atlas ---
        if (inImageArea && imageAlpha > 0.0) {
            float atlasSize = ceil(sqrt(uTextureCount));
            vec2 atlasPos = vec2(
                mod(textIndex, atlasSize),
                floor(textIndex / atlasSize)
            );
            vec2 atlasUV = (atlasPos + imageUV) / atlasSize;
            atlasUV.y = 1.0 - atlasUV.y;

            vec3 imageColor = texture2D(uImageAtlas, atlasUV).rgb;
            color = mix(color, imageColor, imageAlpha);
        }

        // --- Sample text atlas ---
        if (inTextArea) {
            vec2 textCoord = vec2((cellUV.x - 0.05) / 0.9,
                                  (cellUV.y - textY) / textHeight);

            float atlasSize = ceil(sqrt(uTextureCount));
            vec2 atlasPos = vec2(
                mod(textIndex, atlasSize),
                floor(textIndex / atlasSize)
            );
            vec2 atlasUV = (atlasPos + textCoord) / atlasSize;
            atlasUV.y = 1.0 - atlasUV.y;

            vec4 textColor = texture2D(uTextAtlas, atlasUV);

            color = mix(color, textColor.rgb, textColor.a);
        }

        // --- Border fade ---
        float fade = 1.0 - smoothstep(1.2, 1.6, radius);
        color *= fade;

        gl_FragColor = vec4(color, 1.0);
    }
`;

