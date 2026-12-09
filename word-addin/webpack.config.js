/* eslint-disable no-undef */

const devCerts = require("office-addin-dev-certs");
const CopyWebpackPlugin = require("copy-webpack-plugin");
const HtmlWebpackPlugin = require("html-webpack-plugin");
const webpack = require("webpack");
const path = require("node:path");

const urlDev = "https://localhost:3000/";

// Adresse publique du complément Word.
// Définie au moment de la compilation de production.
const urlProd = process.env.THELYSON_WORD_BASE_URL?.trim();

async function getHttpsOptions() {
  const httpsOptions = await devCerts.getHttpsServerOptions();
  return { ca: httpsOptions.ca, key: httpsOptions.key, cert: httpsOptions.cert };
}

module.exports = async (env, options) => {
  const dev = options.mode === "development";

  // Charger les variables propres au complément Word
  // uniquement pendant le développement local.
  //
  // Le fichier .env.local est enregistré sur l'ordinateur
  // du développeur et n'est pas envoyé sur GitHub.
  //
  // En Production, cette étape est ignorée :
  // Vercel fournit lui-même les variables d'environnement.

  if (dev) {
    require("dotenv").config({
      path: path.join(__dirname, ".env.local"),

      // Le fichier local est prioritaire sur les anciennes
      // variables conservées dans le terminal PowerShell.
      override: true,
    });
  }

  // En production, refuser un manifeste sans adresse HTTPS valide.
  // Le développement local conserve son manifeste localhost.
  if (!dev) {
    if (
      !urlProd ||
      !urlProd.startsWith("https://") ||
      !urlProd.endsWith("/") ||
      urlProd.includes("localhost") ||
      urlProd.includes("contoso.com")
    ) {
      throw new Error(
        "THELYSON_WORD_BASE_URL doit être une adresse HTTPS publique " +
          "se terminant par / (exemple : https://word.example.com/)."
      );
    }

    const parsedUrl = new URL(urlProd);

    if (
      parsedUrl.origin + "/" !== urlProd ||
      parsedUrl.hostname === "127.0.0.1" ||
      parsedUrl.hostname === "0.0.0.0"
    ) {
      throw new Error(
        "THELYSON_WORD_BASE_URL doit désigner uniquement l'origine HTTPS du complément."
      );
    }
  }

  // En développement, conserver notre API locale.
  // En production, l'adresse est fournie par l'hébergeur.
  const apiBaseUrl = dev ? "https://localhost:3001" : process.env.THELYSON_API_BASE_URL?.trim();

  if (!apiBaseUrl || !apiBaseUrl.startsWith("https://") || apiBaseUrl.endsWith("/")) {
    throw new Error(
      "THELYSON_API_BASE_URL doit contenir une adresse HTTPS " + "sans barre oblique finale."
    );
  }

  // Identifiant public de l'application OAuth Clerk Word.
  // Development : client Clerk Development.
  // Production  : client Clerk Production.
  const wordOAuthClientId = process.env.THELYSON_WORD_OAUTH_CLIENT_ID?.trim();

  // Refuser de compiler avec un identifiant manquant.
  // Aucun identifiant Development ne doit être utilisé
  // par défaut dans un build Production.
  if (!wordOAuthClientId) {
    throw new Error(
      "THELYSON_WORD_OAUTH_CLIENT_ID doit être configuré " + "pour compiler le complément Word."
    );
  }

  const config = {
    devtool: "source-map",
    entry: {
      polyfill: ["core-js/stable", "regenerator-runtime/runtime"],
      taskpane: ["./src/taskpane/taskpane.ts", "./src/taskpane/taskpane.html"],
      commands: "./src/commands/commands.ts",
    },
    output: {
      clean: true,
    },
    resolve: {
      extensions: [".ts", ".html", ".js"],
    },
    module: {
      rules: [
        {
          test: /\.ts$/,
          exclude: /node_modules/,
          use: {
            loader: "babel-loader",
          },
        },
        {
          test: /\.html$/,
          exclude: /node_modules/,
          use: "html-loader",
        },
        {
          test: /\.(png|jpg|jpeg|gif|ico)$/,
          type: "asset/resource",
          generator: {
            filename: "assets/[name][ext][query]",
          },
        },
      ],
    },
    plugins: [
      new webpack.DefinePlugin({
        // URL de l'API Next.js.
        __THELYSON_API_BASE_URL__: JSON.stringify(apiBaseUrl),

        // Client ID OAuth Clerk du complément Word.
        // La valeur dépend de l'environnement du build.
        __THELYSON_WORD_OAUTH_CLIENT_ID__: JSON.stringify(wordOAuthClientId),
      }),

      new HtmlWebpackPlugin({
        filename: "taskpane.html",
        template: "./src/taskpane/taskpane.html",
        chunks: ["polyfill", "taskpane"],
      }),
      new CopyWebpackPlugin({
        patterns: [
          {
            from: "assets/*",
            to: "assets/[name][ext][query]",
          },
          {
            from: "manifest*.xml",
            to: "[name]" + "[ext]",

            transform(content) {
              if (dev) {
                // Conserver le manifeste de développement inchangé.
                return content;
              }

              const manifest = content.toString();

              return (
                manifest
                  // En Production, les ressources Word sont hébergées
                  // sur word.orelien.fr au lieu de localhost:3000.
                  .split(urlDev)
                  .join(urlProd)

                  // Utiliser un identifiant Office distinct pour
                  // éviter les conflits avec le complément local.
                  // Cet identifiant doit rester stable entre les déploiements.
                  .replace(
                    "<Id>b71f9f6b-7f9e-47a1-bd83-1b713742a0bb</Id>",
                    "<Id>5a2ed199-162c-4efe-b736-8f2194df9faa</Id>"
                  )
              );
            },
          },
        ],
      }),
      new HtmlWebpackPlugin({
        filename: "commands.html",
        template: "./src/commands/commands.html",
        chunks: ["polyfill", "commands"],
      }),
    ],
    devServer: {
      headers: {
        "Access-Control-Allow-Origin": "*",
      },
      server: {
        type: "https",
        options:
          env.WEBPACK_BUILD || options.https !== undefined
            ? options.https
            : await getHttpsOptions(),
      },
      port: process.env.npm_package_config_dev_server_port || 3000,
    },
  };

  return config;
};
