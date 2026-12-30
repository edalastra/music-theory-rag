import { ChatBedrockConverse, BedrockEmbeddings } from "@langchain/aws";
import type { Config } from "../config/env.js";

// Credenciais AWS vêm da cadeia padrão do SDK (env vars, ~/.aws/credentials, SSO etc.)

export function createChatModel(bedrock: Config["bedrock"]): ChatBedrockConverse {
    return new ChatBedrockConverse({
        model: bedrock.chatModelId,
        region: bedrock.region,
        temperature: bedrock.temperature,
    });
}

export function createEmbeddings(bedrock: Config["bedrock"]): BedrockEmbeddings {
    return new BedrockEmbeddings({
        model: bedrock.embeddingModelId,
        region: bedrock.region,
    });
}
