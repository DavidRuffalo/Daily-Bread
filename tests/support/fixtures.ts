import { readdirSync, readFileSync } from 'node:fs'
import type { ContractFixture, ErrorFixture, ScenarioFixture } from './fixtureTypes.ts'

export const fixtureDirectory = new URL('../../browser-tests/fixtures/', import.meta.url)

export const fixtureText = (name: string) => readFileSync(new URL(name, fixtureDirectory), 'utf8')

export const scenarioFiles = readdirSync(fixtureDirectory).filter((name) => /^\d\d-.*\.json$/.test(name)).sort()

export const scenarios: ScenarioFixture[] = scenarioFiles.map((name) => JSON.parse(fixtureText(name)))
export const contracts: ContractFixture = JSON.parse(fixtureText('contracts.json'))
export const refusals: ErrorFixture = JSON.parse(fixtureText('errors.json'))

export const scenario = (number: number): ScenarioFixture => scenarios[number - 1]
